// @harness-uid u_rzpjc6wqqy
import type {
	TrackerDispatchDecision,
	TrackerDispatchItem,
	TrackerDispatchOutcome,
	TrackerDispatchPolicy,
	TrackerDispatchSnapshot,
	TrackerDispatchWrites,
	TrackerLaunchPick,
	TrackerReceiptUsage,
	TrackerRunReceipt
} from '../TrackerDispatcherService.types';
import {
	automaticRequestHold,
	canonicalNode,
	inactive,
	matchesRequest,
	minute,
	schedulingHold
} from './launchEligibility';
import {
	failedRunOutcome,
	giveUp,
	hostResourceHold,
	ordinaryRetry,
	retryItemPatch
} from './runGiveUp';

export function etaFor(
	item: TrackerDispatchItem | null,
	policy: TrackerDispatchPolicy,
	now: number
) {
	const due = item?.due;
	const datetime = due && due.length > 10 ? Date.parse(due) : NaN;
	return datetime > now + 15 * minute ? datetime : now + (policy.defaultEtaMinutes ?? 120) * minute;
}

export function queueRun(
	snapshot: TrackerDispatchSnapshot,
	input: {
		item: TrackerDispatchItem;
		token: string;
		pick: TrackerLaunchPick | { error: string };
		previous?: TrackerRunReceipt;
	},
	policy: TrackerDispatchPolicy,
	now: number
): TrackerRunReceipt {
	const { item, token, pick, previous } = input;
	return {
		node: canonicalNode(policy.node, policy),
		id: snapshot.nextRunId,
		item_id: item.id,
		auto_token: token,
		launch_source: item.launch!.source,
		attempt: (previous?.attempt ?? 0) + 1,
		escalated_from: previous?.id ?? null,
		...modelFields(item, pick, previous),
		task_type: policy.taskType?.(item) ?? previous?.task_type ?? null,
		state: 'queued',
		outcome: null,
		failure_reason: null,
		queued_at: now,
		started_at: null,
		ended_at: null,
		eta_at: null,
		revision: 0
	};
}

function modelFields(
	item: TrackerDispatchItem,
	pick: TrackerLaunchPick | { error: string },
	previous?: TrackerRunReceipt
) {
	const project = item.project ?? item.agent ?? null;
	if ('error' in pick)
		return {
			rung: 'none',
			cli: 'none' as const,
			model: item.model ?? 'unknown',
			effort: null,
			pinned: false,
			kind: item.kind,
			project,
			reason: null
		};
	const { rung } = pick;
	return {
		rung: rung.id,
		cli: rung.cli,
		model: rung.model,
		effort: rung.effort ?? null,
		pinned: previous?.pinned ?? Boolean(rung.pinned),
		kind: pick.kind,
		project,
		reason: pick.reason
	};
}
export function reviseRun(
	run: TrackerRunReceipt,
	patch: Partial<TrackerRunReceipt>
): TrackerRunReceipt {
	return { ...run, ...patch, revision: run.revision + 1 };
}

export function recordRun(
	run: TrackerRunReceipt,
	item?: TrackerDispatchWrites['item']
): TrackerDispatchDecision {
	return { result: { status: 'recorded', run }, writes: { runs: [run], ...(item && { item }) } };
}

export function finishRun(
	run: TrackerRunReceipt,
	{
		outcome,
		reason,
		now,
		exitCode,
		usage
	}: {
		outcome: TrackerDispatchOutcome;
		reason: string | null;
		now: number;
		exitCode?: number | null;
		usage?: TrackerReceiptUsage;
	}
) {
	return reviseRun(run, {
		...receiptUsage(usage),
		state: 'finished',
		outcome,
		failure_reason: reason,
		ended_at: now,
		...(exitCode != null && { exit_code: exitCode })
	});
}
function receiptUsage(usage: TrackerReceiptUsage = {}) {
	const fields = [
		'input_tokens',
		'output_tokens',
		'cache_read_tokens',
		'cache_write_tokens',
		'cost_usd',
		'credits_balance'
	] as const;
	return Object.fromEntries(
		fields.filter((key) => usage[key] !== undefined).map((key) => [key, usage[key]])
	);
}

export function failRun(
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	failure: {
		outcome: 'failed' | 'rejected' | 'timed_out' | 'abandoned' | 'blocked';
		reason: string;
		exitCode?: number | null;
		startup?: boolean;
		reopen?: boolean;
		note?: string;
		usage?: TrackerReceiptUsage;
	},
	{ policy, now }: { policy: TrackerDispatchPolicy; now: number }
): TrackerDispatchDecision {
	const { item } = snapshot;
	const finished = finishRun(run, { ...failure, outcome: failedRunOutcome(failure), now });
	const fallback =
		item && !hostResourceHold(finished.failure_reason)
			? policy.mapFallback?.(item, finished)
			: undefined;
	const reopen = retryItemPatch(item, failure, fallback);
	if (!item || retryHeld(item, run, { reopen, mapped: fallback !== undefined }, { policy, now }))
		return recordFailedRun(finished, failure.reopen ? reopen : undefined);
	const pick = fallback === undefined ? ordinaryRetry(item, finished, failure, policy) : fallback;
	if (!pick) return recordFailedRun(finished, giveUp(snapshot, finished, reopen));
	const retry = queueRun(
		snapshot,
		{ item, token: run.auto_token, pick, previous: run },
		policy,
		now
	);
	return {
		result: { status: 'recorded', run: finished, retry },
		writes: { runs: [finished, retry], failedRunId: finished.id, ...(reopen && { item: reopen }) }
	};
}

function retryHeld(
	item: TrackerDispatchItem,
	run: TrackerRunReceipt,
	{ reopen, mapped }: { reopen?: TrackerDispatchWrites['item']; mapped: boolean },
	{ policy, now }: { policy: TrackerDispatchPolicy; now: number }
) {
	// The watchdog owns retries across recovery tokens except for the bounded map fallback.
	if (run.launch_source === 'recovery' && !mapped) return true;
	if (
		!item ||
		!matchesRequest(item, run, policy) ||
		unavailableRetry(item, reopen?.status === 'open')
	)
		return true;
	return retryLaunchHold({ ...item, ...reopen }, run, mapped, { policy, now });
}

function retryLaunchHold(
	item: TrackerDispatchItem,
	run: TrackerRunReceipt,
	mapped: boolean,
	{ policy, now }: { policy: TrackerDispatchPolicy; now: number }
) {
	if (mapped && run.launch_source === 'manual') return Boolean(schedulingHold(item, now));
	const continuing = run.started_at === null && item.status === 'open';
	return Boolean(automaticRequestHold(item, policy, now, continuing || mapped));
}

function recordFailedRun(run: TrackerRunReceipt, item?: TrackerDispatchWrites['item']) {
	const { result, writes } = recordRun(run, item);
	return { result, writes: { ...writes, failedRunId: run.id } };
}

function unavailableRetry(item: TrackerDispatchItem, reopen?: boolean) {
	return inactive(item) && !reopen;
}
