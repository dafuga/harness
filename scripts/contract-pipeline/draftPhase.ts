// @harness-uid u_h2cj5iwl23
import { createHash } from 'node:crypto';
import { checkDraft } from './checkDraft';
import { checkedCall, completeJobs } from './checkedCall';
import { writerBatchPrompt, writerPrompt, spotCheckPrompt } from './modelPrompts';
import { connectionUses } from './peerHandoffs';
import { saveDraft } from './pipelineArtifacts';
import { orderBatch, pipelineBatches } from './pipelinePool';
import { contractDraftSchema, contractReviewSchema, draftBatchSchema } from './pipelineSchemas';
import type { Draft, DraftPhase, PipelineRun, PlannedModule, WriterWork } from './pipeline.types';

export async function draftContracts(phase: DraftPhase, run: PipelineRun): Promise<Draft[]> {
	const { modules, shapes, decisions } = phase;
	const sampled = spotChecks(modules, run.scope.revision);
	const work = modules.map((unit) => ({
		unit,
		provides: shapes.get(unit.id) ?? [],
		uses: connectionUses(unit, shapes),
		decisions: decisions ?? [],
		canRequestChanges: decisions === undefined
	}));
	const batches = pipelineBatches(work, run.parallel);
	const results = await completeJobs(batches.map((batch) => draftBatch(batch, sampled, run)));
	return results.flat();
}

async function draftBatch(batch: WriterWork[], sampled: Set<string>, run: PipelineRun) {
	const drafts = await run.schedule(
		() =>
			batch.length === 1
				? writeDraft(batch[0], run).then((draft) => [draft])
				: writeBatch(batch, run),
		false
	);
	return completeJobs(
		batch.map((work, index) => finishDraft(work, drafts[index], sampled.has(work.unit.id), run))
	);
}

function writeDraft(work: WriterWork, run: PipelineRun, finding?: string): Promise<Draft> {
	const { id } = work.unit;
	const prompt = writerPrompt(run.scope, work);
	return checkedCall(
		{
			stage: 'write',
			unit: id,
			prompt: finding ? prompt + '\nRepair the reviewer finding: ' + finding : prompt,
			schema: contractDraftSchema,
			check: (result) => checkDraft(result, work)
		},
		run
	);
}

async function writeBatch(batch: WriterWork[], run: PipelineRun): Promise<Draft[]> {
	const { drafts } = await checkedCall(
		{
			stage: 'write',
			unit: batch[0].unit.id,
			unitCount: batch.length,
			prompt: writerBatchPrompt(run.scope, batch),
			schema: draftBatchSchema,
			check(result) {
				orderedDrafts(batch, result.drafts).forEach((draft, index) => {
					try {
						checkDraft(draft, batch[index]);
					} catch (error) {
						throw new Error(batch[index].unit.id + ': ' + (error as Error).message);
					}
				});
			}
		},
		run
	);
	return orderedDrafts(batch, drafts);
}

function orderedDrafts(batch: WriterWork[], drafts: Array<{ id: string; draft: Draft }>): Draft[] {
	return orderBatch(
		batch.map(({ unit }) => unit.id),
		drafts
	).map(({ draft }) => draft);
}

async function finishDraft(work: WriterWork, draft: Draft, sampled: boolean, run: PipelineRun) {
	const { id } = work.unit;
	const round = work.canRequestChanges ? 1 : 2;
	await saveDraft(run.out, id, round, draft);
	run.record({ event: 'checker-passed', unit: id });
	let checked = draft;
	if (sampled && !draft.requests.length) {
		checked = await reviewedDraft(work, draft, run);
		if (checked !== draft) await saveDraft(run.out, id, round + 2, checked);
	}
	await sendHandoffs(id, checked, run);
	run.lock?.(work.unit, checked);
	return checked;
}

async function reviewedDraft(work: WriterWork, draft: Draft, run: PipelineRun) {
	const id = work.unit.id;
	const evidence = writerPrompt(run.scope, work);
	const review = (candidate: Draft) =>
		run.schedule(() => spotCheck(id, spotCheckPrompt(evidence, candidate), run), true);
	let candidate = draft;
	for (let attempt = 0; attempt <= 2; attempt++) {
		const verdict = await review(candidate);
		if (verdict.approved) return candidate;
		if (attempt === 2) break;
		candidate = await run.schedule(
			() => writeDraft({ ...work, canRequestChanges: false }, run, verdict.reason),
			true
		);
	}
	throw new Error(`Opus spot-check rejected ${id} after correction. See events.ndjson.`);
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

async function spotCheck(id: string, prompt: string, run: PipelineRun) {
	const verdict = await run.call('spot-check', contractReviewSchema, prompt, id);
	run.record({ event: 'verdict', stage: 'spot-check', unit: id, ...verdict });
	return verdict;
}

export function spotCount(size: number) {
	return Math.ceil(size / 10);
}

function spotChecks(modules: PlannedModule[], revision: string): Set<string> {
	const rank = (id: string) =>
		createHash('sha256')
			.update(revision + ':' + id)
			.digest('hex');
	const ranked = modules.map(({ id }) => ({ id, rank: rank(id) }));
	ranked.sort((a, b) => a.rank.localeCompare(b.rank));
	return new Set(ranked.slice(0, spotCount(modules.length)).map(({ id }) => id));
}
