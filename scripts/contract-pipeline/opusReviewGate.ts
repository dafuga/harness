// @harness-uid u_h2cj5iwl23
import { join, resolve } from 'node:path';
import { loadBatchRun, loadLatestConnections, loadStoredMap } from './batchState';
import { buildContractsDigest } from './contractsDigest';
import { matchesModel } from './liveAdapters';
import { OpusApprovalGateError, type OpusApprovalRecord } from './opusApproval';
import { opusReviewPrompt, opusReviewVerdictSchema } from './opusReviewPrompt';
import {
	defaultReviewAdapters,
	finalizeOpusApproval,
	parseOpusVerdicts,
	reviseFlaggedModules,
	splitOpusShards,
	type OpusReviewAdapters,
	type ReviewAccounting
} from './opusReviewSupport';
import { appendEvent } from './pipelineArtifacts';
import type { WriterEffort } from './pipeline.types';

export type { OpusReviewAdapters };

export interface OpusReviewGateOptions {
	root?: string;
	maxRounds?: number;
	opusShards?: number;
	budgetUsd?: number;
	parallel?: number;
	effort?: WriterEffort;
	signal?: AbortSignal;
	onApproved?: (unitIds: string[], record: OpusApprovalRecord) => void | Promise<void>;
}

export async function runOpusReviewGate(
	directory: string,
	options: OpusReviewGateOptions = {},
	customAdapters?: OpusReviewAdapters
): Promise<OpusApprovalRecord> {
	const out = resolve(directory);
	const root = resolve(options.root ?? process.cwd());
	const maxRounds = options.maxRounds ?? 3;
	const opusShards = Math.max(1, options.opusShards ?? 1);
	const budgetUsd = options.budgetUsd ?? 5;
	const parallel = options.parallel ?? 4;
	const signal = options.signal ?? new AbortController().signal;
	const adapters = customAdapters ?? defaultReviewAdapters(root);
	const run = await loadBatchRun(out);
	const [map, connections] = await Promise.all([loadStoredMap(out), loadLatestConnections(out)]);
	const verdicts: OpusApprovalRecord['verdicts'] = {};
	const acct: ReviewAccounting = {
		startedAt: new Date().toISOString(),
		startedMs: Date.now(),
		opusUsd: 0,
		sonnetUsd: 0,
		unmeteredCalls: 0,
		rounds: [],
		model: 'claude-opus-5-5'
	};
	let opusSessionId: string | undefined;
	let toReview = [...run.units];
	for (let round = 1; round <= maxRounds; round++) {
		const roundStart = Date.now();
		const step = await runOpusRound(
			{ out, round, maxRounds, opusShards, budgetUsd, effort: options.effort ?? 'medium', signal },
			{ toReview, opusSessionId, adapters, acct }
		);
		opusSessionId = step.sessionId;
		for (const item of step.verdicts)
			verdicts[item.id] = { verdict: item.verdict, feedback: item.feedback };
		const newlyApproved = step.verdicts.filter((v) => v.verdict === 'APPROVE').map((v) => v.id);
		const flagged = step.verdicts.filter((v) => v.verdict === 'CHANGES');
		if (!flagged.length) {
			acct.rounds.push({
				round,
				durationMs: Date.now() - roundStart,
				opusDurationMs: step.durationMs,
				sonnetDurationMs: 0,
				flagged: 0
			});
			const record = await finalizeOpusApproval(out, run, verdicts, {
				acct,
				approved: true,
				rounds: round,
				maxRounds
			});
			if (newlyApproved.length) await options.onApproved?.(newlyApproved, record);
			return record;
		}
		if (round === maxRounds) {
			acct.rounds.push({
				round,
				durationMs: Date.now() - roundStart,
				opusDurationMs: step.durationMs,
				sonnetDurationMs: 0,
				flagged: flagged.length
			});
			await finalizeOpusApproval(out, run, verdicts, {
				acct,
				approved: false,
				rounds: round,
				maxRounds
			});
			const names = flagged.map((f) => f.id).join(', ');
			await adapters.alertCos(
				run.item,
				`Opus contract review exhausted ${maxRounds} round(s); still flagged (${flagged.length}): ${names}. Haiku build remains gated.`,
				signal
			);
			throw new OpusApprovalGateError(
				`Opus review did not approve batch after ${maxRounds} round(s); flagged: ${names}.`
			);
		}
		if (newlyApproved.length && options.onApproved) {
			const partial = await finalizeOpusApproval(out, run, verdicts, {
				acct,
				approved: false,
				rounds: round,
				maxRounds
			});
			await options.onApproved(newlyApproved, partial);
		}
		const sonnetStart = Date.now();
		await reviseFlaggedModules(
			{
				out,
				root,
				run,
				map,
				connections,
				parallel,
				budgetUsd,
				effort: options.effort ?? 'low',
				signal
			},
			flagged,
			adapters,
			acct
		);
		acct.rounds.push({
			round,
			durationMs: Date.now() - roundStart,
			opusDurationMs: step.durationMs,
			sonnetDurationMs: Date.now() - sonnetStart,
			flagged: flagged.length
		});
		toReview = flagged.map((f) => f.id);
	}
	throw new OpusApprovalGateError('Opus review loop exited unexpectedly.');
}

async function runOpusRound(
	cfg: {
		out: string;
		round: number;
		maxRounds: number;
		opusShards: number;
		budgetUsd: number;
		effort: WriterEffort;
		signal: AbortSignal;
	},
	state: {
		toReview: string[];
		opusSessionId?: string;
		adapters: OpusReviewAdapters;
		acct: ReviewAccounting;
	}
) {
	const shards = splitOpusShards(state.toReview, cfg.round === 1 ? cfg.opusShards : 1);
	const opusStart = Date.now();
	const shardResults = await Promise.all(
		shards.map(async (units) => {
			const digest = await buildContractsDigest(cfg.out, units);
			appendEvent(cfg.out, {
				event: 'start',
				stage: 'opus-review',
				round: cfg.round,
				units: units.length
			});
			const result = await state.adapters.model({
				stage: 'opus-review',
				prompt: opusReviewPrompt(digest, cfg.round, units),
				schema: opusReviewVerdictSchema,
				readOnlyDir: join(cfg.out, 'drafts'),
				resume: shards.length === 1 ? state.opusSessionId : undefined,
				effort: cfg.effort,
				budget: cfg.budgetUsd,
				signal: cfg.signal
			});
			if (!matchesModel(result.model, 'claude-opus-5-5'))
				throw new OpusApprovalGateError('Opus review ran a non-Opus model: ' + result.model);
			state.acct.model = result.model;
			state.acct.opusUsd += result.costUsd;
			const parsed = parseOpusVerdicts(result.data, units);
			return { result, parsed };
		})
	);
	const durationMs = Date.now() - opusStart;
	const verdicts = shardResults.flatMap((s) => s.parsed.verdicts);
	const flaggedCount = verdicts.filter((v) => v.verdict === 'CHANGES').length;
	const roundCost = shardResults.reduce((sum, s) => sum + s.result.costUsd, 0);
	appendEvent(cfg.out, {
		event: 'finish',
		stage: 'opus-review',
		round: cfg.round,
		model: state.acct.model,
		costUsd: roundCost,
		durationMs,
		approved: verdicts.length - flaggedCount,
		flagged: flaggedCount
	});
	state.adapters.report?.(
		`[opus-review] round ${cfg.round}/${cfg.maxRounds}: ${verdicts.length - flaggedCount}/${verdicts.length} approved, ${flaggedCount} flagged (${(durationMs / 1000).toFixed(1)}s, $${roundCost.toFixed(4)})`
	);
	return {
		verdicts,
		durationMs,
		sessionId:
			shards.length === 1 ? (shardResults[0].result.sessionId ?? state.opusSessionId) : undefined
	};
}
