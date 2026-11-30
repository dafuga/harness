// @harness-uid u_h2cj5iwl23
import type { z } from 'zod';
import { checkDraft } from './checkDraft';
import { completeJobs } from './checkedCall';
import { writerBatchPrompt, writerPrompt, writerSelfReviewPrompt } from './modelPrompts';
import { connectionUses } from './peerHandoffs';
import { saveDraft } from './pipelineArtifacts';
import { orderBatch, pipelineBatches } from './pipelinePool';
import { contractDraftSchema, draftBatchSchema } from './pipelineSchemas';
import type { Draft, DraftPhase, PipelineRun, PlannedModule, WriterWork } from './pipeline.types';

export async function draftContracts(phase: DraftPhase, run: PipelineRun): Promise<Draft[]> {
	const { modules, shapes, decisions } = phase;
	const work = modules.map((unit, index) => ({
		effort: run.writerEffort(index),
		unit,
		provides: shapes.get(unit.id) ?? [],
		uses: connectionUses(unit, shapes),
		decisions: decisions ?? [],
		canRequestChanges: decisions === undefined
	}));
	const batches = writerBatches(work, run.parallel);
	const results = await completeJobs(
		batches.map(async (batch) => {
			const drafts = await draftBatch(batch, run);
			return batch.map(({ unit }, index) => [unit.id, drafts[index]] as const);
		})
	);
	const drafted = new Map(results.flat());
	return modules.map(({ id }) => drafted.get(id)!);
}

function writerBatches(work: WriterWork[], parallel: number) {
	const groups = [
		work.filter(({ effort }) => effort === 'low'),
		work.filter(({ effort }) => effort === 'medium')
	];
	const batches = groups.flatMap((group) =>
		group.length > 16
			? [group.slice(0, 1), ...pipelineBatches(group.slice(1), parallel)]
			: pipelineBatches(group, parallel)
	);
	return batches.sort((a, b) => work.indexOf(a[0]) - work.indexOf(b[0]));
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

function writeDraft(work: WriterWork, run: PipelineRun, finding?: string): Promise<Draft> {
	const prompt = writerPrompt(run.scope, work);
	return writerSession(
		{
			work,
			unitCount: 1,
			prompt: finding ? prompt + '\nCorrect this exact checker error: ' + finding : prompt,
			schema: contractDraftSchema,
			findings: (draft) => findDraftIssues([work], [draft])
		},
		run
	);
}

async function writeBatch(batch: WriterWork[], run: PipelineRun): Promise<Draft[]> {
	const { drafts } = await writerSession(
		{
			work: batch[0],
			unitCount: batch.length,
			prompt: writerBatchPrompt(run.scope, batch),
			schema: draftBatchSchema,
			findings: (result) => findDraftIssues(batch, orderedDrafts(batch, result.drafts))
		},
		run
	);
	return orderedDrafts(batch, drafts);
}

async function writerSession<T>(
	request: {
		work: WriterWork;
		unitCount: number;
		prompt: string;
		schema: z.ZodType<T>;
		findings: (data: T) => Array<{ unit: string; reason: string }>;
	},
	run: PipelineRun
): Promise<T> {
	const { work, unitCount, prompt, schema, findings } = request;
	const { unit, effort } = work;
	let sessionId: string | undefined;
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
		rejected = findings(first);
	} catch (error) {
		rejected = [{ unit: unit.id, reason: (error as Error).message }];
	}
	for (const finding of rejected)
		run.record({ event: 'checker-rejected', stage: 'write', effort, ...finding });
	return run.call('self-review', schema, writerSelfReviewPrompt(rejected), unit.id, {
		unitCount,
		effort,
		resume: sessionId
	});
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

function orderedDrafts(batch: WriterWork[], drafts: Array<{ id: string; draft: Draft }>): Draft[] {
	return orderBatch(
		batch.map(({ unit }) => unit.id),
		drafts
	).map(({ draft }) => draft);
}

async function finishDraft(work: WriterWork, draft: Draft, run: PipelineRun) {
	const { id } = work.unit;
	const round = work.canRequestChanges ? 1 : 2;
	draft = await validateWriterDraft(work, draft, run);
	await saveDraft(run.out, id, round, draft);
	run.record({ event: 'checker-passed', unit: id, effort: work.effort });
	await sendHandoffs(id, draft, run);
	run.lock?.(work.unit, draft);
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

async function sendHandoffs(id: string, draft: Draft, run: PipelineRun) {
	for (const request of draft.requests)
		await run.peer(
			id,
			request.owner,
			request.shape.name,
			'Change requested: ' + JSON.stringify(request)
		);
}
