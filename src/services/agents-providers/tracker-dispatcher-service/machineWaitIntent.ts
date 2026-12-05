// @harness-uid u_rzpjc6wqqy
import { createHash } from 'node:crypto';
import type { TrackerMachineWait } from '../../../utils/projects-sessions/trackerMachineWait.types';
import type {
	TrackerDispatchDecision,
	TrackerDispatchItem,
	TrackerDispatchPolicy,
	TrackerDispatchSnapshot,
	TrackerLaunchIntent
} from '../TrackerDispatcherService.types';
import {
	automaticRequestHold,
	canonicalNode,
	continuesStartedRun,
	hasOpenSession,
	knownNode,
	skip
} from './launchEligibility';

/** Decide against the same live item and run snapshot used by the normal launch dispatcher. */
export function machineWaitIntent(
	snapshot: TrackerDispatchSnapshot,
	request: { version: string; wait: TrackerMachineWait },
	policy: TrackerDispatchPolicy,
	now: number
): TrackerDispatchDecision {
	const { item, runs } = snapshot;
	const { launchHost, owner } = request.wait;
	if (!policy.hub || item?.status !== 'blocked' || item.owner !== owner)
		return skip('ignored', 'machine wait or owner changed');
	const target = canonicalNode(launchHost, policy);
	const continuing = continuesStartedRun('recovery', runs, { ...policy, node: target });
	const open = { ...item, status: 'open' } as const;
	const hold = automaticRequestHold(open, policy, now, continuing);
	if (hold) return skip('held', hold);
	if (!knownNode(target, policy) || !matchesAssignedHost(item.computer, target, policy))
		return skip('held', 'machine wait does not match the assigned launch host');
	const token = createHash('sha256').update(`${item.id}:${request.version}`).digest('hex');
	if (existingAttempt(snapshot, token, policy, now))
		return skip('conflict', 'item already has a session or a launch request');
	const intent = { token, target, source: 'recovery' } as const;
	const localHold = localAdmission(open, intent, policy);
	if (localHold) return skip('held', localHold);

	return {
		result: { status: 'requested', intent },
		writes: {
			item: {
				launch: intent,
				status: 'open',
				blockedReason: null,
				appendNote: `Capacity wait cleared. Tracker queued one retry on ${target}. ${waitResumeInstructions(request.wait)}`
			}
		}
	};
}

function localAdmission(
	item: TrackerDispatchItem,
	intent: TrackerLaunchIntent,
	policy: TrackerDispatchPolicy
) {
	if (intent.target !== canonicalNode(policy.node, policy)) return null;
	const pick = policy.pickModel(item);
	return 'error' in pick ? pick.error : policy.admit(item, intent, pick.rung);
}

function matchesAssignedHost(
	computer: string | null | undefined,
	target: string,
	policy: TrackerDispatchPolicy
) {
	const assigned = canonicalNode(computer ?? 'auto', policy);
	return assigned === 'auto' || assigned === target;
}

function existingAttempt(
	snapshot: TrackerDispatchSnapshot,
	token: string,
	policy: TrackerDispatchPolicy,
	now: number
) {
	const { item, runs } = snapshot;
	if (runs.some(({ state, auto_token }) => state !== 'finished' || auto_token === token))
		return true;
	const launch = item?.launch;
	const pendingLaunch = launch && !runs.some(({ auto_token }) => auto_token === launch.token);
	return Boolean(pendingLaunch) || hasOpenSession(snapshot, policy, now);
}

function waitResumeInstructions({ prerequisites, scope }: TrackerMachineWait) {
	const receipts = prerequisites.flatMap((condition) =>
		condition.kind === 'check-receipt'
			? [`${condition.request} for ${condition.commit} on ${condition.host}`]
			: []
	);
	return receipts.length
		? `Resume from the passing exact ${scope} receipt: ${receipts.join(', ')}.`
		: `Keep verification scoped to the ${scope} check plan.`;
}
