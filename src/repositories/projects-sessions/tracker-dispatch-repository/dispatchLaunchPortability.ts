// @harness-uid u_ksy76trvsj
import type {
	TrackerDispatchItem,
	TrackerDispatchSnapshot,
	TrackerRunReceipt
} from '../../../services/agents-providers/TrackerDispatcherService.types';
import {
	canonicalNode,
	schedulingHold
} from '../../../services/agents-providers/tracker-dispatcher-service/launchEligibility';

export function canRequeueStoppedRun(snapshot: TrackerDispatchSnapshot, run: TrackerRunReceipt) {
	const { item, runs, openSession, activeSessionKeys } = snapshot;
	return (
		item?.status === 'in_progress' &&
		!item.launch &&
		item.scheduleOff &&
		!openSession &&
		!activeSessionKeys?.length &&
		!runs.some((entry) => entry !== run && entry.state !== 'finished')
	);
}

export function canMoveUnclaimedLaunch(
	snapshot: TrackerDispatchSnapshot,
	node: string,
	token: string,
	now: number
) {
	const { item, runs, openSession, activeSessionKeys } = snapshot;
	if (!item || !portableLaunchItem(item, now) || openSession || activeSessionKeys?.length)
		return false;
	return (
		ownsPortableLaunch(item, node, token) &&
		!runs.some((run) => run.auto_token === token || run.state !== 'finished')
	);
}

function ownsPortableLaunch(item: TrackerDispatchItem, node: string, token: string) {
	if (item.adapterDueOwner && canonicalNode(item.adapterDueOwner, {}) !== node) return false;
	const intent = item.launch;
	return (
		intent?.token === token &&
		(intent.source === 'due' || intent.source === 'automatic') &&
		intent.target !== null &&
		canonicalNode(intent.target, {}) === node
	);
}

function portableLaunchItem(item: TrackerDispatchItem, now: number) {
	return !item.sensitive && !item.repo && schedulingHold(item, now) === null;
}
