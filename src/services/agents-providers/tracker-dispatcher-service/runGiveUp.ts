// @harness-uid u_rzpjc6wqqy
import type {
	TrackerDispatchItem,
	TrackerDispatchOutcome,
	TrackerLaunchPick,
	TrackerDispatchPolicy,
	TrackerDispatchSnapshot,
	TrackerDispatchWrites,
	TrackerRunReceipt
} from '../TrackerDispatcherService.types';
import { trackerResourceHoldPrefix } from '../../../utils/projects-sessions/trackerHostResourceHold';
import { crashedRun } from '../../projects-sessions/tracker-native-runtime-service/trackerItemModelEvidence';

export function declinedHostLaunch(reason?: string | null): boolean {
	return Boolean(reason?.startsWith('Tracker host declined the reserved launch'));
}

/** A busy or short computer says nothing about the work, so it never uses up the retry budget. */
export function hostResourceHold(reason?: string | null): boolean {
	return Boolean(reason?.startsWith(trackerResourceHoldPrefix));
}

export function failedRunOutcome(failure: {
	startup?: boolean;
	outcome: NonNullable<TrackerRunReceipt['outcome']>;
	reason: string;
}): NonNullable<TrackerRunReceipt['outcome']> {
	return failure.startup && declinedHostLaunch(failure.reason) ? 'rejected' : failure.outcome;
}

/** A bounded retry of an explicit launch carries that item's original permission. */
export function manualMapFallback(run: TrackerRunReceipt): boolean {
	return (
		run.launch_source === 'manual' &&
		run.escalated_from != null &&
		run.reason?.startsWith('fallback:') === true
	);
}

export function retryRung(
	item: TrackerDispatchItem,
	run: TrackerRunReceipt,
	policy: TrackerDispatchPolicy,
	startup = false
) {
	return startup && hostResourceHold(run.failure_reason)
		? currentPick(item, policy)
		: budgetedRetryRung(item, run, policy, startup);
}

function budgetedRetryRung(
	item: TrackerDispatchItem,
	run: TrackerRunReceipt,
	policy: TrackerDispatchPolicy,
	startup: boolean
) {
	const declined = startup && declinedHostLaunch(run.failure_reason);
	const geminiOverflow = !startup && !run.pinned && /^gemini-4-(?:hydrogen|neon)$/.test(run.model);
	const limit = retryLimit(policy, { geminiOverflow, declined });
	if (run.attempt > limit || run.cli === 'none') return null;
	if (!startup || declined) return rungAfterFailure(item, run, policy);
	// A failed startup says nothing about the model, so it takes the current pick without climbing.
	return currentPick(item, policy);
}

function currentPick(item: TrackerDispatchItem, policy: TrackerDispatchPolicy) {
	const pick = policy.pickModel(item);
	return 'error' in pick ? null : pick.rung;
}

function retryLimit(
	policy: TrackerDispatchPolicy,
	{ geminiOverflow, declined }: { geminiOverflow: boolean; declined: boolean }
) {
	if (policy.maxRetries !== undefined) return policy.maxRetries;
	if (geminiOverflow) return 7;
	return declined ? 2 : 1;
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
		.map(({ id, rung, outcome }) => `#${id} ${rung}: ${outcome}`);
	history.push(`#${run.id} ${run.rung}: ${run.outcome}`);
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

export function ordinaryRetry(
	item: TrackerDispatchItem,
	run: TrackerRunReceipt,
	failure: { outcome: TrackerDispatchOutcome; startup?: boolean },
	policy: TrackerDispatchPolicy
) {
	const rung = retryRung(item, run, policy, failure.startup);
	return (
		rung && {
			rung,
			kind: run.kind ?? item.kind,
			reason: `retry after ${run.rung} ${failure.outcome}`
		}
	);
}

export function retryItemPatch(
	item: TrackerDispatchItem | null,
	failure: { reopen?: boolean; note?: string },
	fallback?: TrackerLaunchPick | null
): TrackerDispatchWrites['item'] {
	if (!fallback) return failure.reopen ? { status: 'open', appendNote: failure.note } : undefined;
	const note = [failure.note, `${fallback.reason} → ${fallback.rung.model}:${fallback.rung.effort}`]
		.filter(Boolean)
		.join('\n');
	return item?.status === 'blocked'
		? { status: 'in_progress', blockedReason: null, appendNote: note }
		: { ...(failure.reopen && { status: 'open' }), appendNote: note };
}
