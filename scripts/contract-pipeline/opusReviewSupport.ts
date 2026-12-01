// @harness-uid u_h2cj5iwl23
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
	batchContractHash,
	loadGitSources,
	loadLatestDrafts,
	syncTaskFile,
	type BatchRunInfo,
	type StoredModuleMap
} from './batchState';
import { alertChiefOfStaff, liveAdapters, matchesModel } from './liveAdapters';
import { OpusApprovalGateError, writeOpusApproval, type OpusApprovalRecord } from './opusApproval';
import {
	opusReviewVerdictSchema,
	sonnetRevisionPrompt,
	type OpusReviewResponse
} from './opusReviewPrompt';
import { appendEvent, saveDraft } from './pipelineArtifacts';
import { writePipelineCosts } from './pipelineCosts';
import { pipelinePool } from './pipelinePool';
import { contractDraftSchema } from './pipelineSchemas';
import type { ModelRequest, ModelResult, Shape, WriterEffort } from './pipeline.types';

export interface OpusReviewAdapters {
	model(request: ModelRequest): Promise<ModelResult>;
	alertCos(item: string, message: string, signal: AbortSignal): Promise<void>;
	loadSource?(revision: string, unitId: string, files: string[]): Promise<Record<string, string>>;
	report?(line: string): void;
}

export interface ReviewAccounting {
	startedAt: string;
	startedMs: number;
	opusUsd: number;
	sonnetUsd: number;
	unmeteredCalls: number;
	rounds: OpusApprovalRecord['timing']['rounds'];
	model: string;
}

export interface RevisionContext {
	out: string;
	root: string;
	run: BatchRunInfo;
	map: StoredModuleMap;
	connections: Record<string, Shape[]>;
	parallel: number;
	budgetUsd: number;
	effort: WriterEffort;
	signal: AbortSignal;
}

export async function reviseFlaggedModules(
	ctx: RevisionContext,
	flagged: OpusReviewResponse['verdicts'],
	adapters: OpusReviewAdapters,
	acct: ReviewAccounting
): Promise<void> {
	const drafts = await loadLatestDrafts(
		ctx.out,
		flagged.map((f) => f.id)
	);
	const schedule = pipelinePool(ctx.parallel);
	const filesByUnit = new Map(ctx.map.modules.map((m) => [m.id, m.files ?? []]));
	await Promise.all(
		flagged.map((item) =>
			schedule(async () => {
				const loaded = drafts.get(item.id)!;
				const files = filesByUnit.get(item.id) ?? [];
				const sources = adapters.loadSource
					? await adapters.loadSource(ctx.run.sourceCommit, item.id, files)
					: await loadGitSources(ctx.root, ctx.run.sourceCommit, item.id, files);
				const start = Date.now();
				appendEvent(ctx.out, { event: 'start', stage: 'sonnet-revision', unit: item.id });
				const result = await adapters.model({
					stage: 'sonnet-revision',
					unit: item.id,
					prompt: sonnetRevisionPrompt({
						unitId: item.id,
						draft: loaded.draft,
						feedback: item.feedback,
						sources,
						provides: ctx.connections[item.id] ?? loaded.draft.provides
					}),
					schema: contractDraftSchema,
					effort: ctx.effort,
					budget: ctx.budgetUsd,
					signal: ctx.signal
				});
				const durationMs = Date.now() - start;
				if (!matchesModel(result.model, 'claude-sonnet-5-5'))
					throw new OpusApprovalGateError('Sonnet revision ran wrong model: ' + result.model);
				acct.sonnetUsd += result.costUsd;
				const revised = contractDraftSchema.parse(result.data);
				await saveDraft(ctx.out, item.id, loaded.round + 1, revised);
				await syncTaskFile(ctx.out, item.id, revised);
				appendEvent(ctx.out, {
					event: 'finish',
					stage: 'sonnet-revision',
					unit: item.id,
					model: result.model,
					costUsd: result.costUsd,
					durationMs
				});
			}, false)
		)
	);
}

export async function finalizeOpusApproval(
	out: string,
	run: BatchRunInfo,
	verdicts: OpusApprovalRecord['verdicts'],
	meta: { acct: ReviewAccounting; approved: boolean; rounds: number; maxRounds: number }
): Promise<OpusApprovalRecord> {
	const { acct, approved, rounds, maxRounds } = meta;
	const drafts = await loadLatestDrafts(out, run.units);
	const contractHashes: Record<string, string> = {};
	for (const id of run.units) contractHashes[id] = drafts.get(id)!.hash;
	const record: OpusApprovalRecord = {
		version: 1,
		approved,
		approvedAt: new Date().toISOString(),
		model: acct.model,
		sourceCommit: run.sourceCommit,
		batchHash: batchContractHash(contractHashes),
		contractHashes,
		rounds,
		maxRounds,
		verdicts,
		timing: {
			startedAt: acct.startedAt,
			durationMs: Date.now() - acct.startedMs,
			includedInTimedTarget: true,
			rounds: acct.rounds
		},
		cost: {
			totalUsd: acct.opusUsd + acct.sonnetUsd,
			opusUsd: acct.opusUsd,
			sonnetRevisionUsd: acct.sonnetUsd,
			unmeteredCalls: acct.unmeteredCalls
		}
	};
	await writeOpusApproval(out, record);
	const report = {
		approved: record.approved,
		rounds: record.rounds,
		timing: record.timing,
		cost: record.cost
	};
	await writeFile(join(out, 'opus-review-report.json'), JSON.stringify(report, null, 2) + '\n', {
		mode: 0o600
	});
	await writePipelineCosts(out).catch(() => undefined);
	return record;
}

export function parseOpusVerdicts(
	raw: unknown,
	expectedUnits: readonly string[]
): OpusReviewResponse {
	const parsed = opusReviewVerdictSchema.parse(raw);
	const expected = new Set(expectedUnits);
	const seen = new Set<string>();
	for (const entry of parsed.verdicts) {
		if (!expected.has(entry.id) || seen.has(entry.id))
			throw new OpusApprovalGateError(
				'Opus review returned unknown or duplicate unit: ' + entry.id
			);
		if (entry.verdict === 'CHANGES' && entry.feedback.length === 0)
			throw new OpusApprovalGateError(
				'Opus CHANGES verdict missing concrete feedback for ' + entry.id
			);
		seen.add(entry.id);
	}
	if (seen.size !== expected.size) {
		const missing = expectedUnits.filter((id) => !seen.has(id));
		throw new OpusApprovalGateError('Opus review omitted verdict for: ' + missing.join(', '));
	}
	return parsed;
}

export function splitOpusShards(units: string[], count: number): string[][] {
	const shardCount = Math.min(Math.max(1, count), units.length);
	const buckets: string[][] = Array.from({ length: shardCount }, () => []);
	for (const [i, unit] of units.entries()) buckets[i % shardCount].push(unit);
	return buckets;
}

export function defaultReviewAdapters(root: string): OpusReviewAdapters {
	const live = liveAdapters(root);
	return {
		model: live.model,
		alertCos: (item, message, signal) => alertChiefOfStaff(root, item, message, signal),
		report: console.log
	};
}
