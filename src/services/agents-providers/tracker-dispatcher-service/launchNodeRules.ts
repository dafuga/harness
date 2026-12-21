// @harness-uid u_rzpjc6wqqy
import { trackerReminderTitle } from '../../../utils/projects-sessions/trackerUnattendedHold';
import type {
	TrackerDispatchDecision,
	TrackerDispatchItem,
	TrackerDispatchPolicy,
	TrackerLaunchIntent
} from '../TrackerDispatcherService.types';

const fleetAliases = new Map([
	['mac', 'daniel-primary-mbp'],
	['mb2', 'harbor-mbp-2'],
	['box', 'grok-box']
]);
export const trackerFleetNodes = [...fleetAliases.values(), 'dcnuc3'];

export function trackerNodeNames(node: string, hub: boolean): string[] {
	return [
		...new Set([
			node,
			...(hub ? ['box'] : []),
			...[...fleetAliases].filter(([, target]) => target === node).map(([alias]) => alias)
		])
	];
}

export const minute = 60_000;

export function canonicalNode(
	name: string,
	policy: Pick<TrackerDispatchPolicy, 'resolveHost'>
): string {
	const node = name.trim().toLowerCase();
	return fleetAliases.get(node) ?? policy.resolveHost?.(node) ?? node;
}

export function knownNode(name: string, policy: TrackerDispatchPolicy): boolean {
	const known = [...fleetAliases.keys(), ...trackerFleetNodes, policy.node];
	return known.includes(name) || Boolean(policy.resolveHost?.(name));
}

export function ownsLaunch(intent: TrackerLaunchIntent, policy: TrackerDispatchPolicy): boolean {
	return intent.target
		? canonicalNode(intent.target, policy) === canonicalNode(policy.node, policy)
		: policy.hub === true;
}

export function inactive(item: Pick<TrackerDispatchItem, 'deleted' | 'status'>) {
	return item.deleted === true || item.status === 'done' || item.status === 'ignored';
}

// A flag can request feedback while work continues. Explicit dependencies hold recovery.
export function trackerFlagBlocksRecovery(question?: string | null): boolean {
	return /(?:^\s*(?:Blocked:|Tracker recovery:)|\b(?:cannot|can[’']t|unable to|must not|do not|don't)\s+(?:safely\s+)?(?:continue|proceed|resume|relaunch)\b|\b(?:blocked(?: on| by| until)|(?:waiting|paused|on hold) (?:on|for|until))\b)/i.test(
		question ?? ''
	);
}

export function startable(item: TrackerDispatchItem) {
	return (
		!inactive(item) &&
		item.kind === 'task' &&
		(item.status === 'open' || item.status === 'in_progress') &&
		!item.awaitingAnswer &&
		!trackerReminderTitle(item.title)
	);
}

export function skip(
	status: 'held' | 'conflict' | 'ignored',
	reason: string
): TrackerDispatchDecision {
	return { result: { status, reason } };
}
