// @harness-uid u_rzpjc6wqqy
import type {
	TrackerDispatchItem,
	TrackerDispatchPolicy,
	TrackerDispatchSnapshot,
	TrackerDispatchWrites,
	TrackerRunReceipt
} from '../TrackerDispatcherService.types';

import { namedTrackerModelHold } from '../../../utils/agents-providers/trackerExplicitModel';

export function retryRung(
	item: TrackerDispatchItem,
	run: TrackerRunReceipt,
	policy: TrackerDispatchPolicy,
	{ startup = false, runs }: { startup?: boolean; runs: readonly TrackerRunReceipt[] }
) {
	const limit = policy.maxRetries ?? defaultRetryLimit(run, runs, startup);
	if (run.attempt > limit || run.cli === 'none' || namedTrackerModelHold(item)) return null;
	if (!startup) return policy.retryModel(item, run);
	// A failed startup says nothing about the model, so it takes the current pick without climbing.
	const pick = policy.pickModel(item);
	return 'error' in pick ? null : pick.rung;
}

function defaultRetryLimit(
	run: TrackerRunReceipt,
	runs: readonly TrackerRunReceipt[],
	startup: boolean
) {
	if (startup || run.pinned) return 1;
	if (/^gemini-4-(?:hydrogen|neon)$/.test(run.model)) return 7;
	// A Sol medium fallback still gets its high retry even if Gemini used the first attempt.
	return ranNeonBeforeSol(run, runs) ? run.attempt : 1;
}

function ranNeonBeforeSol(run: TrackerRunReceipt, runs: readonly TrackerRunReceipt[]) {
	if (run.pinned || run.model !== 'gpt-6.2-sol' || run.effort !== 'medium') return false;
	const previous = runs.find(
		({ id, node, auto_token }) =>
			id === run.escalated_from && node === run.node && auto_token === run.auto_token
	);
	return previous?.model === 'gemini-4-neon';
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
