// @harness-uid u_4pgfvaopdt
import { isTrackerPing, isTrackerCosMessage } from './isTrackerPing';
import type { TrackerItemInput, TrackerItemValue } from './normalizeTrackerItemFields.types';
import type {
	TrackerItemAction,
	TrackerItemChange,
	TrackerItemMutationContext,
	TrackerItemSnapshot,
	TrackerItemTransition
} from './planTrackerItemMutation.types';
import {
	normalizeTrackerDue,
	normalizeTrackerReminder,
	trackerIsoTime
} from './normalizeTrackerDue';
import { trackerReminderLaunchFields } from './trackerItemLaunchFields';
import { parseTrackerMachineWait, trackerMachineWaitReason } from './trackerMachineWait';
import { isTrackerAwaitingAnswer } from './isTrackerAwaitingAnswer';
import { trackerItemError } from './trackerItemError';
import { trackerItemValueOr } from './trackerItemValueOr';
import { trackerAskTransitions } from './trackerAskTransitions';
import { trackerOpenDecision } from '../../helpers/projects-sessions/trackerOpenDecision';
import {
	guardTrackerDuplicate,
	trackerMoveOn,
	trackerNextStepFields,
	trackerParkNextStep
} from './trackerItemInput';
import { trackerResolveItem } from './trackerResolveItem';
import { finishTrackerOccurrence, finishTrackerReminder } from './finishTrackerOccurrence';
const start = { status: 'in_progress' };

export const trackerItemTransitions: Record<
	Exclude<TrackerItemAction, 'update'>,
	TrackerItemTransition
> = {
	start: () => ({ fields: start }),
	reopen: () => ({ fields: { status: 'open' } }),
	remove: () => ({ fields: { deleted: 1 } }),
	block: blockItem,
	unblock: unblockItem,
	progress: (_, body) => appendText('progress', body.text, start),
	note: (_, body) => appendText('note', body.text, {}),
	flag: flagItem,
	chase: (_, body) => ({ fields: { 'chase+': body.note ?? null } }),
	park: trackerParkNextStep,
	'move-on': trackerMoveOn,
	priority: (_, body) => ({ fields: { priority: body.priority ?? null } }),
	remind: (item, body, context) => {
		if (item.status === 'done' || item.status === 'ignored')
			throw trackerItemError('only active items can be reminded', 409);
		const remind_at = normalizeTrackerReminder(body.at, context.now);
		if (!body.reminder) return { fields: { remind_at } };
		if (item.every && item.kind !== 'reminder')
			throw trackerItemError('this item repeats a job; remove --every before converting it');
		return { fields: { remind_at, kind: 'reminder', ...trackerReminderLaunchFields } };
	},
	answer: trackerAskTransitions.answer,
	unflag: () => ({ fields: { needs_daniel: 0 } }),
	resolve: trackerResolveItem,
	done: finishItem,
	ignore: ignoreItem,
	unignore: unignoreItem
};
const waitingOnCoordinator = /\bwaiting on (?:the )?coordinator(?:\s+([0-9a-z]{6,10}))?\b/i;

/** A block records a dependency. Only `flag` asks Daniel, so blocking never does. */
function blockItem(item: TrackerItemSnapshot, body: TrackerItemInput): TrackerItemChange {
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

function unblockItem(item: TrackerItemSnapshot, body: TrackerItemInput): TrackerItemChange {
	if (item.status !== 'blocked') {
		throw trackerItemError(
			`item ${item.id.slice(0, 6)} is not blocked (status ${item.status})`,
			409
		);
	}
	return {
		fields: start,
		appendNote: body.note ? `unblocked: ${body.note}` : 'unblocked'
	};
}

function appendText(
	action: 'note' | 'progress',
	text: TrackerItemValue,
	fields: TrackerItemInput
): TrackerItemChange {
	if (!text) throw trackerItemError(`${action} text required`);
	return { fields, appendNote: text };
}

function flagItem(
	item: TrackerItemSnapshot,
	body: TrackerItemInput,
	context: TrackerItemMutationContext
): TrackerItemChange {
	if (body.question && isTrackerCosMessage(String(body.question)))
		return { fields: {}, appendNote: `for Chief of Staff: ${body.question}` };
	guardTrackerDuplicate(context, {
		text: `${item.title} ${trackerItemValueOr(body.question, item.question) ?? ''}`,
		agent: item.agent,
		excludeId: item.id,
		force: body.force,
		askingDaniel: true
	});
	return {
		fields: {
			needs_daniel: 1,
			resolved: 0,
			...(body.question ? { question: body.question } : {}),
			...trackerAskTransitions.choiceFields(item, body)
		}
	};
}

function finishItem(
	item: TrackerItemSnapshot,
	body: TrackerItemInput,
	context: TrackerItemMutationContext
): TrackerItemChange {
	if (item.every && body.next_step !== undefined)
		throw trackerItemError('recurring items cannot have a next step');
	if (item.kind === 'reminder' && item.every) return finishTrackerReminder(item, body, context);
	if (item.every) return finishTrackerOccurrence(item, body, context);
	if (body.failed) throw trackerItemError('--failed is only for recurring items');
	guardOpenDecision(item, body);
	const decision = body.next_step === undefined ? {} : trackerNextStepFields(body.next_step);
	return { fields: { status: 'done', ...decision }, appendNote: body.note };
}

/** A finished item must not bury a question Daniel has not answered; pings and an explicit next step for Daniel do not count. */
function guardOpenDecision(item: TrackerItemSnapshot, body: TrackerItemInput): void {
	const ask = trackerOpenDecision(item);
	const handsOff = body.next_step !== undefined || Boolean(item.next_step);
	if (!ask || handsOff || body.force || isTrackerPing(ask.question)) return;
	throw trackerItemError(
		'item has an unanswered flag for Daniel: answer, resolve or unflag it first (or pass --force to finish it and keep the flag in the digest)',
		409
	);
}

function ignoreItem(
	item: TrackerItemSnapshot,
	body: TrackerItemInput,
	context: TrackerItemMutationContext
): TrackerItemChange {
	const reason = String(trackerItemValueOr(body.reason, '')).trim();
	if (!reason) throw trackerItemError('ignore needs --reason "<why>"');
	if (item.status === 'ignored') {
		throw trackerItemError(`item ${item.id.slice(0, 6)} is already ignored`, 409);
	}
	const by = trackerItemValueOr(body.by, 'unknown');
	const until = body.until ? `; until ${normalizeTrackerDue(body.until, context)}` : '';
	return {
		fields: {
			status: 'ignored',
			ignored_reason: reason,
			ignored_by: by,
			ignored_at: trackerIsoTime(context.now),
			ignored_until: trackerItemValueOr(body.until, null),
			ignored_prev_status: trackerItemValueOr(item.status, 'open')
		},
		appendNote: `ignored by ${by}: ${reason}${until}`
	};
}

function unignoreItem(item: TrackerItemSnapshot, body: TrackerItemInput): TrackerItemChange {
	if (item.status !== 'ignored') {
		throw trackerItemError(
			`item ${item.id.slice(0, 6)} is not ignored (status ${item.status})`,
			409
		);
	}
	const previous = item.ignored_prev_status;
	const status = previous && previous !== 'ignored' ? previous : 'open';
	const note = body.note ? `: ${body.note}` : '';
	return {
		fields: {
			status,
			ignored_until: null,
			...(item.needs_daniel && !item.resolved ? { needs_daniel: 1 } : {})
		},
		appendNote: `unignored by ${trackerItemValueOr(body.by, 'unknown')}${note}; back to ${status}`
	};
}
