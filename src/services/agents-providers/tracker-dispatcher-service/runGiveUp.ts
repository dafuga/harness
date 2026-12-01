// @harness-uid u_rzpjc6wqqy
import type {
	TrackerDispatchItem,
	TrackerDispatchPolicy,
	TrackerDispatchSnapshot,
	TrackerDispatchWrites,
	TrackerRunReceipt
} from '../TrackerDispatcherService.types';
import { crashedRun } from '../../projects-sessions/tracker-native-runtime-service/trackerItemModelEvidence';

export function retryRung(
	item: TrackerDispatchItem,
	run: TrackerRunReceipt,
	policy: TrackerDispatchPolicy,
	startup = false
) {
	const geminiOverflow = !startup && !run.pinned && /^gemini-4-(?:hydrogen|neon)$/.test(run.model);
	// Four efforts per model give ordinary Gemini work seven retries by default.
	const limit = policy.maxRetries ?? (geminiOverflow ? 7 : 1);
	if (run.attempt > limit || run.cli === 'none') return null;
	if (!startup) return rungAfterFailure(item, run, policy);
	// A failed startup says nothing about the model, so it takes the current pick without climbing.
	const pick = policy.pickModel(item);
	return 'error' in pick ? null : pick.rung;
}

/**
 * The first restart after a crash resumes the conversation, which another provider cannot do.
 * Only the item's own pin may move it there.
 */
function rungAfterFailure(
	item: TrackerDispatchItem,
	run: TrackerRunReceipt,
	policy: TrackerDispatchPolicy
) {
	const next = policy.retryModel(item, run);
	const { cli, model, effort } = run;
	if (!next || next.cli === cli || next.pinned || run.attempt > 1) return next;
	if ((cli !== 'claude' && cli !== 'codex') || !crashedRun(run, [])) return next;
	return { id: run.rung, cli, model, effort: effort ?? undefined, pinned: Boolean(run.pinned) };
}

export function giveUp(
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	reopen?: TrackerDispatchWrites['item']
): TrackerDispatchWrites['item'] {
	const { item, runs } = snapshot;
	if (!item || (item.status === 'done' && !reopen)) return undefined;
	const history = runs
		.filter((attempt) => attempt.auto_token === run.auto_token && attempt.id !== run.id)
		.map(({ rung, outcome }) => `${rung}: ${outcome}`);
	history.push(`${run.rung}: ${run.outcome}`);
	const reason = `auto-launch gave up after ${run.attempt} attempt(s) (${history.join(', ')}); last: ${run.failure_reason}`;
	return {
		...reopen,
		status: 'blocked',
		awaitingAnswer: true,
		answeredCurrentBlock: false,
		blockedReason: reason,
		question: `Blocked: ${reason}`,
		appendNote: [reopen?.appendNote, `blocked: ${reason}`].filter(Boolean).join('\n')
	};
}
