// @harness-uid u_kw7hf3onif
import { withBuildRound } from '../../../utils/development-tooling/buildTiming';
import type {
	DesignMatchFeedback,
	DesignMatchPartReport,
	DesignMatchRoundRecord
} from './factoryRunUiDesignDiff.types';
import type { TargetWithCrops } from './factoryRunUiDesignMatchConfig';
import {
	buildDesignMatchFeedback,
	formatDesignMatchRoundNote
} from './factoryRunUiDesignMatchStore';
import type { PartLoopEnv } from './factoryRunUiDesignMatchLoop.types';
import type { PartTrack, PhaseBatchHooks } from './factoryRunUiDesignMatchBatch.types';

export type { PartTrack, PhaseBatchHooks };

export function isPageTarget(target: TargetWithCrops): boolean {
	return target.referenceCrops.every((c) => c.id.startsWith('page-'));
}

/** Components first, then assembled pages so page rounds only fix layout and wiring. */
export function partitionDesignMatchPhases(targets: TargetWithCrops[]): TargetWithCrops[][] {
	const components = targets.filter((t) => !isPageTarget(t));
	const pages = targets.filter(isPageTarget);
	return [components, pages].filter((group) => group.length > 0);
}

export function buildBatchedDesignFeedback(
	env: PartLoopEnv,
	pending: Array<{ track: PartTrack; record: DesignMatchRoundRecord; code: string }>
): DesignMatchFeedback {
	const items = pending.map(({ track, record, code }) =>
		buildDesignMatchFeedback(track.target, record, env.cfg.maxRounds, code)
	);
	const primary = items[0];
	if (items.length === 1) return primary;
	return {
		...primary,
		part: items.map((i) => i.part).join('+'),
		summary: items.map((i) => `${i.part}: ${i.summary}`).join(' | '),
		crops: items.flatMap((i) => i.crops),
		diffImagesBase64: items.flatMap((i) => i.diffImagesBase64).slice(0, 2),
		parts: items
	};
}

function recordOutcome(
	env: PartLoopEnv,
	track: PartTrack,
	record: DesignMatchRoundRecord,
	noteTracker: (env: PartLoopEnv, text: string) => number
): 'matched' | 'plateau' | 'continue' {
	track.rounds.push(record);
	track.notes += noteTracker(
		env,
		formatDesignMatchRoundNote(track.target.part, record, env.cfg.maxRounds)
	);
	if (record.targetMet) {
		track.status = 'matched';
		return 'matched';
	}
	if (track.rounds.length > 1 && record.matchPercent <= track.bestMatch) return 'plateau';
	track.bestMatch = Math.max(track.bestMatch, record.matchPercent);
	return 'continue';
}

async function runBatchRound(
	env: PartLoopEnv,
	active: PartTrack[],
	roundNum: number,
	hooks: PhaseBatchHooks
) {
	const results = await Promise.all(
		active.map(async (track) => ({
			track,
			...(await hooks.evaluate(env, track.target, roundNum))
		}))
	);
	const avg = results.reduce((s, r) => s + r.roundRecord.matchPercent, 0) / results.length;
	const pending = results.filter(
		(r) => recordOutcome(env, r.track, r.roundRecord, hooks.noteTracker) === 'continue'
	);
	return { avg, code: results[0]?.uiPartCode ?? '', pending };
}

async function rerunBatch(
	env: PartLoopEnv,
	pending: Array<{ track: PartTrack; roundRecord: DesignMatchRoundRecord; uiPartCode: string }>,
	roundNum: number
): Promise<boolean> {
	env.params.bag.designMatchFeedback = buildBatchedDesignFeedback(
		env,
		pending.map((r) => ({ track: r.track, record: r.roundRecord, code: r.uiPartCode }))
	);
	const label = pending.map((r) => r.track.target.part).join('+');
	const next = await withBuildRound(label, roundNum + 1, () =>
		env.params.rerunCodePart(env.lockedRung)
	);
	if (next.receipt.status !== 'failed') return true;
	for (const r of pending) r.track.status = 'error';
	return false;
}

function restoreBestCode(env: PartLoopEnv, tracks: PartTrack[], bestCode: string) {
	if (bestCode && tracks.every((t) => t.status !== 'matched')) {
		env.params.bag['ui-part-code'] = bestCode;
	}
	delete env.params.bag.designMatchFeedback;
}

export async function runDesignMatchPhaseBatch(
	env: PartLoopEnv,
	phaseTargets: TargetWithCrops[],
	hooks: PhaseBatchHooks
): Promise<DesignMatchPartReport[]> {
	const tracks = phaseTargets.map<PartTrack>((target) => ({
		target,
		rounds: [],
		started: performance.now(),
		notes: 0,
		status: 'max-rounds-reached',
		bestMatch: -1
	}));
	let active = [...tracks];
	let best = { avg: -1, code: String(env.params.bag['ui-part-code'] ?? '') };
	for (let roundNum = 1; roundNum <= env.cfg.maxRounds && active.length; roundNum++) {
		const { avg, code, pending } = await runBatchRound(env, active, roundNum, hooks);
		if (avg > best.avg) best = { avg, code: code || best.code };
		active = pending.map((r) => r.track);
		if (!active.length || roundNum >= env.cfg.maxRounds) break;
		if (!(await rerunBatch(env, pending, roundNum))) break;
	}
	restoreBestCode(env, tracks, best.code);
	return tracks.map((t) =>
		hooks.finalize(
			env,
			t.target,
			{ status: t.status, started: t.started, notes: t.notes },
			t.rounds
		)
	);
}
