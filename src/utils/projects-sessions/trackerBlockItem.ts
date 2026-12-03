// @harness-uid u_4pgfvaopdt
import type { TrackerItemInput } from './normalizeTrackerItemFields.types';
import type { TrackerItemChange, TrackerItemSnapshot } from './planTrackerItemMutation.types';
import { parseTrackerMachineWait, trackerMachineWaitReason } from './trackerMachineWait';
import { isTrackerAwaitingAnswer } from './isTrackerAwaitingAnswer';
import { trackerItemError } from './trackerItemError';
import { trackerItemValueOr } from './trackerItemValueOr';

const waitingOnCoordinator = /\bwaiting on (?:the )?coordinator(?:\s+([0-9a-z]{6,10}))?\b/i;

/** A block records a dependency. Only `flag` asks Daniel, so blocking never does. */
export function trackerBlockItem(
	item: TrackerItemSnapshot,
	body: TrackerItemInput
): TrackerItemChange {
	if (body.machine_wait !== undefined) return blockOnMachine(item, body);
	const raw = String(trackerItemValueOr(body.reason, '')).trim();
	if (!raw) throw trackerItemError('block reason required');
	const reason = repointCoordinatorBlock(item, raw);
	return {
		fields: { status: 'blocked', blocked_reason: reason },
		appendNote: `blocked: ${reason}`
	};
}

function blockOnMachine(item: TrackerItemSnapshot, body: TrackerItemInput): TrackerItemChange {
	if (body.reason) throw trackerItemError('use a machine wait or a manual block reason');
	if (item.status !== 'open' && item.status !== 'in_progress')
		throw trackerItemError('only open or in-progress tasks can register a machine wait', 409);
	if (!taskAllowsMachineWait(item))
		throw trackerItemError(
			'a machine wait requires a task with no separate decision or next step',
			409
		);
	const wait = parseTrackerMachineWait(body.machine_wait);
	if (wait.owner !== item.owner)
		throw trackerItemError('the machine wait owner must match the task owner', 409);
	const reason = trackerMachineWaitReason(wait);
	return {
		fields: { status: 'blocked', blocked_reason: reason, machine_wait: JSON.stringify(wait) },
		appendNote: `blocked: ${reason}`
	};
}

function taskAllowsMachineWait(item: TrackerItemSnapshot) {
	return (
		(item.kind ?? 'task') === 'task' &&
		!item.every &&
		!item.next_step &&
		!isTrackerAwaitingAnswer({ ...item, review_status: item.chief_review })
	);
}

function repointCoordinatorBlock(item: TrackerItemSnapshot, reason: string): string {
	const match = waitingOnCoordinator.exec(reason);
	if (!match) return reason;
	const owner = coordinatorBlockOwner(item, match[1]);
	const target = owner ? `waiting on owner ${owner}` : 'waiting on owner item';
	return reason.replace(waitingOnCoordinator, target);
}

function coordinatorBlockOwner(item: TrackerItemSnapshot, named?: string): string | null {
	const owner = item.owner?.replace(/\s+coordinator\b/gi, '').trim();
	if (owner && !/^(?:unassigned|chief of staff|cos)$/i.test(owner)) return owner;
	if (item.parent?.trim()) return item.parent.trim().slice(0, 6);
	return named ?? null;
}
