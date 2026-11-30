// @harness-uid u_h2cj5iwl23
import { createHash } from 'node:crypto';
import { checkDraft } from './checkDraft';
import { checkedCall, completeJobs } from './checkedCall';
import { writerPrompt, spotCheckPrompt } from './modelPrompts';
import { connectionUses } from './peerHandoffs';
import { saveDraft } from './pipelineArtifacts';
import { contractDraftSchema, contractReviewSchema } from './pipelineSchemas';
import type { Draft, DraftPhase, PipelineRun, PlannedModule, WriterWork } from './pipeline.types';

export function draftContracts(phase: DraftPhase, run: PipelineRun): Promise<Draft[]> {
	const { modules, shapes, decisions } = phase;
	const sampled = spotChecks(modules, run.scope.revision);
	return completeJobs(
		modules.map(async (unit) => {
			const work = {
				unit,
				provides: shapes.get(unit.id) ?? [],
				uses: connectionUses(unit, shapes),
				decisions: decisions ?? [],
				canRequestChanges: decisions === undefined
			};
			const prompt = writerPrompt(run.scope, work);
			const draft = await run.schedule(() => writeDraft({ ...work, prompt }, run), false);
			if (sampled.has(unit.id) && !draft.requests.length) {
				await run.schedule(() => spotCheck(unit.id, spotCheckPrompt(prompt, draft), run), true);
			}
			return draft;
		})
	);
}

async function writeDraft(work: WriterWork & { prompt: string }, run: PipelineRun) {
	const { id } = work.unit;
	const draft = await checkedCall(
		{
			stage: 'write',
			unit: id,
			prompt: work.prompt,
			schema: contractDraftSchema,
			check: (result) => checkDraft(result, work)
		},
		run
	);
	await saveDraft(run.out, id, work.canRequestChanges ? 1 : 2, draft);
	run.record({ event: 'checker-passed', unit: id });
	await sendHandoffs(id, draft, run);
	return draft;
}

async function sendHandoffs(id: string, draft: Draft, run: PipelineRun) {
	for (const { owner, shape } of draft.uses) {
		const request = draft.requests.find(
			(item) => item.owner === owner && item.shape.name === shape.name
		);
		if (request)
			await run.peer(id, owner, shape.name, 'Change requested: ' + JSON.stringify(request));
		else await run.peer(id, owner, shape.name, 'Accepted the published shape.');
	}
}

async function spotCheck(id: string, prompt: string, run: PipelineRun) {
	const verdict = await run.call('spot-check', contractReviewSchema, prompt, id);
	run.record({ event: 'verdict', stage: 'spot-check', unit: id, ...verdict });
	if (!verdict.approved)
		throw new Error(`Opus spot-check rejected ${id}. See events.ndjson for the reason.`);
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
