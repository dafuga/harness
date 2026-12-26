// @harness-uid u_rzpjc6wqqy
import type {
	TrackerDispatchItem,
	TrackerDispatchPolicy,
	TrackerDispatchSnapshot,
	TrackerDueGrant,
	TrackerRunReceipt
} from '../TrackerDispatcherService.types';
import {
	automaticRequestHold,
	continuesStartedRun,
	dueItemHold,
	hasOpenSession,
	ownsLaunch,
	startable
} from './launchEligibility';
import { dueGrantHold } from './dueGrantHold';
import { manualMapFallback } from './runGiveUp';

export function claimHold(
	snapshot: TrackerDispatchSnapshot,
	{
		item,
		grant,
		run
	}: { item: TrackerDispatchItem; grant?: TrackerDueGrant; run?: TrackerRunReceipt },
	policy: TrackerDispatchPolicy,
	now: number
): string | null {
	const intent = item.launch!;
	const automaticRetry = Boolean(run && !manualMapFallback(run));
	const eligibility = claimItemHold(
		item,
		{ retry: automaticRetry, runs: snapshot.runs },
		policy,
		now
	);
	if (eligibility) return eligibility;
	if (!ownsLaunch(intent, policy)) return 'launch is assigned to a different computer';
	if (hasOpenSession(snapshot, policy, now, run)) return 'item already has an open session';
	if (intent.source !== 'due') return pausedAutomaticHold(snapshot, intent.source, automaticRetry);
	const previouslyStarted = snapshot.runs.some(
		({ auto_token, started_at }) => auto_token === intent.token && started_at !== null
	);
	if (item.status !== 'open' && !previouslyStarted) return 'due item is already in progress';
	return (
		dueItemHold(item, policy, now) ?? dueGrantHold(snapshot, { item, intent, grant }, policy, now)
	);
}

function pausedAutomaticHold(
	snapshot: TrackerDispatchSnapshot,
	source: TrackerDispatchItem['launch'] extends infer L
		? L extends { source: infer S }
			? S
			: never
		: never,
	retry: boolean
) {
	return snapshot.due?.paused && (source !== 'manual' || retry)
		? 'automatic launch is paused'
		: null;
}

function claimItemHold(
	item: TrackerDispatchItem,
	{ retry, runs }: { retry: boolean; runs: TrackerDispatchSnapshot['runs'] },
	policy: TrackerDispatchPolicy,
	now: number
) {
	if (policy.enabled === false) return 'launcher disabled';
	const { source } = item.launch!;
	if (source !== 'manual' || retry) {
		const hold = automaticRequestHold(item, policy, now, continuesStartedRun(source, runs, policy));
		if (hold) return hold;
	}
	if (!startable(item)) return 'item is not startable';
	return null;
}
