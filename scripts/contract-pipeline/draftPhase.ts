// @harness-uid u_h2cj5iwl23
import { sourceContractBindings } from './sourceContractBindings';
import { behaviorCues, checkDraft } from './checkDraft';
import { completeJobs } from './checkedCall';
import { writerBatchPrompt, writerPrompt, writerSelfReviewPrompt } from './modelPrompts';
import { completeBatches } from './partialSet';
import { connectionUses } from './peerHandoffs';
import { SonnetCallTimeout } from './modelCalls';
import { smallWrite, smallWriteEnabled } from './smallWrite';
import { saveDraft } from './pipelineArtifacts';
import { orderBatch, pipelineBatches } from './pipelinePool';
import { benchmarkDraftChangesSchema, draftChangesSchema } from './pipelineSchemas';
import type { Draft, DraftPhase, PipelineRun, PlannedModule, WriterWork } from './pipeline.types';

export async function draftContracts(phase: DraftPhase, run: PipelineRun): Promise<Draft[]> {
	const { modules, shapes, decisions } = phase;
	const work = modules.map((unit, index) => ({
		effort: run.writerEffort(index),
		sourceBindings: run.assertionUnits?.has(unit.id)
			? sourceContractBindings(run.scope.sources.get(unit.id) ?? {})
			: undefined,
		behaviorCues: run.scope.fromScratch
			? behaviorCues(Object.values(run.scope.sources.get(unit.id) ?? {}).join('\n'))
			: undefined,
		unit,
		provides: shapes.get(unit.id) ?? [],
		uses: connectionUses(unit, shapes),
		decisions: decisions ?? [],
		canRequestChanges: decisions === undefined
	}));
	const batches = writerBatches(work, run);
	const results = await completeBatches(
		batches.map(async (batch) => {
			const drafts = await draftBatch(batch, run);
			return batch.map(({ unit }, index) => [unit.id, drafts[index]] as const);
		})
	);
	const drafted = new Map(results.flat());
	return modules.map(({ id }) => drafted.get(id)!);
}

function writerBatches(work: WriterWork[], run: PipelineRun) {
	const ordered = work
		.slice()
		.sort((a, b) => run.writerPriority(b.unit.id) - run.writerPriority(a.unit.id));
	const groups = [
		ordered.filter(({ effort }) => effort === 'low'),
		ordered.filter(({ effort }) => effort === 'medium')
	];
	if (ordered.length <= 16) return groups.flatMap((group) => pipelineBatches(group, run.parallel));
	const singles = ordered.slice(0, 12);
	const batches = groups.flatMap((group) => {
		const remaining = group.filter((item) => !singles.includes(item));
		return Array.from({ length: Math.ceil(remaining.length / 3) }, (_, i) =>
			remaining.slice(i * 3, i * 3 + 3)
		);
	});
	return [...singles.map((work) => [work]), ...batches];
}

async function draftBatch(batch: WriterWork[], run: PipelineRun) {
	const drafts = await run.schedule(
		() =>
			batch.length === 1
				? writeDraft(batch[0], run).then((draft) => [draft])
				: writeBatch(batch, run),
		false
	);
	return completeJobs(batch.map((work, index) => finishDraft(work, drafts[index], run)));
}

async function writeDraft(work: WriterWork, run: PipelineRun, finding?: string): Promise<Draft> {
	const base = writerPrompt(run.scope, work);
	const prompt = finding ? base + '\nCorrect this exact checker error: ' + finding : base;
	const [draft] = await writerSession([work], prompt, run);
	return draft;
}

function writeBatch(batch: WriterWork[], run: PipelineRun): Promise<Draft[]> {
	return writerSession(batch, writerBatchPrompt(run.scope, batch), run);
}

async function writerSession(
	batch: WriterWork[],
	prompt: string,
	run: PipelineRun
): Promise<Draft[]> {
	try {
		return await writeAndReview(batch, prompt, run);
	} catch (error) {
		if (!(error instanceof SonnetCallTimeout)) throw error;
		run.record({ event: 'writer-retry', unit: batch[0].unit.id, unitCount: batch.length });
		return writeAndReview(batch, prompt, run);
	}
}

async function writeAndReview(
	batch: WriterWork[],
	prompt: string,
	run: PipelineRun
): Promise<Draft[]> {
	if (smallWriteEnabled(batch)) return [await smallWrite(batch[0], prompt, run)];
	const { unit, effort } = batch[0];
	const unitCount = batch.length;
	const ids = batch.map(({ unit }) => unit.id);
	let sessionId: string | undefined;
	const schema = batch.every((work) => work.sourceBindings)
		? benchmarkDraftChangesSchema
		: draftChangesSchema;
	const first = await run.call('write', schema, prompt, unit.id, {
		unitCount,
		effort,
		onSession: (id) => {
			sessionId = id;
		}
	});
	if (!sessionId)
		throw new Error('Sonnet did not report a resumable writer session for ' + unit.id);
	let rejected: Array<{ unit: string; reason: string }>;
	try {
		rejected = findDraftIssues(
			batch,
			orderBatch(ids, first.changes).map(({ draft }) => draft)
		);
	} catch (error) {
		rejected = [{ unit: unit.id, reason: (error as Error).message }];
	}
	for (const finding of rejected)
		run.record({ event: 'checker-rejected', stage: 'write', effort, ...finding });
	const { changes } = await run.call(
		'self-review',
		schema,
		writerSelfReviewPrompt(rejected),
		unit.id,
		{
			unitCount,
			effort,
			resume: sessionId
		}
	);
	run.record({
		event: 'self-review-changes',
		unit: unit.id,
		changeCount: changes.length,
		units: changes.map(({ id }) => id)
	});
	const checked = mergeChanges(ids, first.changes, changes);
	for (const id of ids) run.reviewSessions?.set(id, sessionId);
	return checked.map(({ draft }) => draft);
}

function mergeChanges(
	ids: string[],
	original: Array<{ id: string; draft: Draft }>,
	changes: Array<{ id: string; draft: Draft }>
) {
	const expected = new Set(ids);
	const changed = new Set(changes.map(({ id }) => id));
	if (changed.size !== changes.length || changes.some(({ id }) => !expected.has(id)))
		throw new Error('Sonnet self-review returned an unknown or duplicate unit.');
	const retained = original.filter(({ id }) => !changed.has(id));
	return orderBatch(ids, [...retained, ...changes]);
}

function findDraftIssues(work: WriterWork[], drafts: Draft[]) {
	return work.flatMap((entry, index) => {
		try {
			checkDraft(drafts[index], entry);
			return [];
		} catch (error) {
			return [{ unit: entry.unit.id, reason: (error as Error).message }];
		}
	});
}

async function finishDraft(work: WriterWork, draft: Draft, run: PipelineRun) {
	const { id } = work.unit;
	const round = work.canRequestChanges ? 1 : 2;
	draft = await validateWriterDraft(work, draft, run);
	await saveDraft(run.out, id, round, draft);
	run.record({ event: 'checker-passed', unit: id, effort: work.effort });
	await sendHandoffs(id, draft, run);
	run.lock?.(
		work.unit,
		draft,
		work.sourceBindings
			? (diagnostic) => reviewAfterFailedAssertion(work, draft, run, diagnostic)
			: undefined
	);
	return draft;
}

async function validateWriterDraft(
	work: WriterWork,
	draft: Draft,
	run: PipelineRun
): Promise<Draft> {
	try {
		checkDraft(draft, work);
		return draft;
	} catch (error) {
		const reason = (error as Error).message;
		run.record({
			event: 'checker-rejected',
			stage: 'write',
			unit: work.unit.id,
			effort: work.effort,
			reason
		});
		const revised = await run.schedule(() => writeDraft(work, run, reason), true);
		checkDraft(revised, work);
		return revised;
	}
}

async function reviewAfterFailedAssertion(
	work: WriterWork,
	draft: Draft,
	run: PipelineRun,
	diagnostic: string
) {
	const session = run.reviewSessions?.get(work.unit.id);
	if (!session || !run.reviewTurns) return;
	const prior = run.reviewTurns.get(session);
	const turn = (prior ?? Promise.resolve())
		.catch(() => undefined)
		.then(() =>
			run.schedule(async () => {
				const { changes } = await run.call(
					'self-review',
					benchmarkDraftChangesSchema,
					[
						'An actual generated assertion failed on the unchanged pinned source.',
						'Inspect the diagnostic and source. Correct the locked contract or assertion table to match source. Preserve responsibility and peer shapes.',
						'Return only this module and its complete corrected draft, or changes: [] if the test rather than the contract is wrong.',
						JSON.stringify({
							unit: work.unit.id,
							diagnostic,
							draft,
							sources: run.scope.sources.get(work.unit.id)
						})
					].join('\n'),
					work.unit.id,
					{ effort: work.effort, resume: session }
				);
				if (changes.length === 0) return;
				const [entry] = orderBatch([work.unit.id], changes);
				if (entry.draft.contract.responsibility !== draft.contract.responsibility)
					throw new Error('Assertion feedback cannot change the published module responsibility.');
				checkDraft(entry.draft, work);
				await saveDraft(run.out, work.unit.id, 3, entry.draft);
				run.record({
					event: 'self-review-changes',
					unit: work.unit.id,
					changeCount: 1,
					source: 'failed-assertion'
				});
				return entry.draft;
			}, true)
		);
	run.reviewTurns.set(session, turn);
	return turn;
}

async function sendHandoffs(id: string, draft: Draft, run: PipelineRun) {
	for (const request of draft.requests)
		await run.peer(
			id,
			request.owner,
			request.shape.name,
			'Change requested: ' + JSON.stringify(request)
		);
}
