// @harness-uid u_rzpjc6wqqy
import { trackerTimeZone } from '../../../utils/projects-sessions/normalizeTrackerDue';
import {
	trackerReminderTitle,
	trackerUnattendedHold
} from '../../../utils/projects-sessions/trackerUnattendedHold';
import type {
	TrackerDispatchItem,
	TrackerDispatchPolicy,
	TrackerDuePolicy
} from '../TrackerDispatcherService.types';
import { canonicalNode } from './launchNodeRules';

export {
	canonicalNode,
	inactive,
	knownNode,
	minute,
	ownsLaunch,
	skip,
	startable,
	trackerFlagBlocksRecovery,
	trackerFleetNodes,
	trackerNodeNames
} from './launchNodeRules';

export function dueOwner(
	item: TrackerDispatchItem,
	due: TrackerDuePolicy,
	policy: TrackerDispatchPolicy
) {
	const computer = item.computer?.trim().toLowerCase();
	const creator = computer && computer !== 'auto' ? computer : item.createdBy;
	const owner = item.adapterDueOwner ?? (due.localDue ? creator : null);
	return owner ? canonicalNode(owner, policy) : null;
}

export function mayScheduleHere(
	item: TrackerDispatchItem,
	due: TrackerDuePolicy,
	policy: TrackerDispatchPolicy
) {
	if (due.paused) return false;
	const owner = dueOwner(item, due, policy);
	const local = canonicalNode(policy.node, policy);
	if (item.adapterDueOwner) return due.adapterDue === true && owner === local;
	if (!due.enabled) return false;
	if (policy.hub && !due.localDue) return true;
	return (
		due.localDue === true &&
		owner === local &&
		(policy.hub === true || due.hubAllowsLocal !== false)
	);
}

export function dueItemHold(item: TrackerDispatchItem, policy: TrackerDispatchPolicy, now: number) {
	return (
		automaticRequestHold(item, policy, now) ?? (item.due || item.start ? null : 'item is not due')
	);
}

export function automaticEnabled(
	policy: Pick<TrackerDispatchPolicy, 'enabled' | 'automaticEnabled'>
) {
	return policy.enabled !== false && policy.automaticEnabled?.() !== false;
}

export function automaticRequestHold(
	item: TrackerDispatchItem,
	policy: TrackerDispatchPolicy,
	now: number,
	continuingStartedWork = false
) {
	return (
		schedulingHold(item, now, policy.timezone) ??
		(automaticEnabled(policy) ? null : 'automatic launcher disabled') ??
		(!continuingStartedWork && item.due && !isDueNow(item.due, policy.timezone, now)
			? 'item is not due'
			: null)
	);
}

export function schedulingHold(
	item: Pick<
		TrackerDispatchItem,
		| 'title'
		| 'kind'
		| 'status'
		| 'agent'
		| 'owner'
		| 'deleted'
		| 'awaitingAnswer'
		| 'scheduleOff'
		| 'scheduleHoldReason'
		| 'recurring'
		| 'start'
		| 'parkedUntil'
	>,
	now: number,
	timezone: string = trackerTimeZone
): string | null {
	if (item.deleted || item.status === 'done' || item.status === 'ignored')
		return 'item is inactive';
	if (item.scheduleOff) return schedulePauseReason(item.scheduleHoldReason);
	if (item.kind !== 'task') return `item is a ${item.kind}; only tasks can launch`;
	if (item.recurring) return 'recurring item';
	return stateHold(item, now, timezone) ?? trackerUnattendedHold(item);
}

function stateHold(
	item: Pick<TrackerDispatchItem, 'awaitingAnswer' | 'status' | 'start' | 'parkedUntil'>,
	now: number,
	timezone: string
): string | null {
	if (item.awaitingAnswer) return 'waiting on Daniel';
	if (item.status === 'blocked') return 'item is blocked';
	if (item.start && !isDueNow(item.start, timezone, now)) return 'item start date is in the future';
	if (Number(item.parkedUntil) > now) return 'item is parked';
	return null;
}

function schedulePauseReason(reason: string | undefined) {
	return reason ?? 'automatic launch opted out';
}

export const finalReportPrefix = 'Final report:';

/** A session that reported and stopped stays stopped until something changes on its item. */
export function finalReportHold(
	run: { outcome?: string | null; failure_reason?: string | null; ended_at?: number | null },
	changedAt: number
): string | null {
	return run.outcome === 'abandoned' &&
		run.failure_reason?.startsWith(finalReportPrefix) &&
		changedAt <= (run.ended_at ?? 0)
		? 'the last session ended with a final report'
		: null;
}

export function isDueNow(due: string | null | undefined, timezone: string, now: number): boolean {
	if (!due) return false;
	if (due.length !== 10) return Date.parse(due) <= now;
	const parts = new Intl.DateTimeFormat('en', {
		timeZone: timezone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).formatToParts(now);
	const date = ['year', 'month', 'day'].map(
		(part) => parts.find(({ type }) => type === part)?.value
	);
	return /^\d{4}-\d{2}-\d{2}$/.test(due) && due <= date.join('-');
}

export {
	activeRun,
	hasOpenSession,
	attemptKey,
	continuesStartedRun,
	matchesRequest
} from './runIdentity';
export { trackerReminderTitle };

export function chooseDueTarget(
	item: TrackerDispatchItem,
	owner: string | null,
	policy: TrackerDispatchPolicy
) {
	const preferred = canonicalNode(item.computer ?? 'auto', policy);
	const requestedNode = owner ?? (preferred === 'auto' ? null : preferred || null);
	const choice = policy.chooseHost(item, { source: 'due', requestedNode });
	const node = choice.node && canonicalNode(choice.node, policy);
	const transferred = Boolean(node && requestedNode && node !== requestedNode);
	if (transferred && requestedNode !== canonicalNode(policy.node, policy))
		return { node: null, why: 'due launch assigned to a different computer' };
	return { ...choice, node, transferred };
}
