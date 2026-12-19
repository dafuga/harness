// @harness-uid u_tsegxommkp
import { z } from 'zod';
import type { TrackerAttachmentListingSource } from '../../../../../../src/utils/projects-sessions/trackerAttachment.types';
import { trackerAttachmentFields } from '../../../../../../src/utils/projects-sessions/trackerAttachments';
import {
	trackerPlanningSchema,
	trackerStageSchema
} from '../../../../../../src/utils/projects-sessions/trackerPlanning';
import { readHomeAskConfirm, readHomeAskOptions } from '../hub-home/homeAskOptions';
import type { HomeAskInput } from '../hub-home/hubHome.types';
import type * as Tracker from './projectOverviewTracker.types';
import {
	asList,
	asRecord,
	oneOf,
	optionalBoolean,
	optionalText,
	optionalTime,
	requiredText,
	requiredTime
} from './trackerFieldValues';
import { ITEM_STATUSES } from './trackerReadTargets';
import { isIncludedItem } from './projectOverviewPrivacy';

/** One Tracker item with only the fields the overview reads. Rejects a malformed one. */
export function parseTrackerItem(
	value: Tracker.TrackerRunDetailValue,
	includeHomeFields: boolean
): Tracker.TrackerItemRecord {
	const row = asRecord(value, 'item');
	const item: Tracker.TrackerItemRecord = {
		id: requiredText(row.id, 'item id'),
		title: requiredText(row.title, 'item title'),
		...itemStatus(row.status, includeHomeFields),
		updated_at: requiredTime(row.updated_at, 'item updated_at'),
		due: optionalTime(row.due, 'item due'),
		agent: optionalText(row.agent, 'item agent'),
		sensitive: optionalBoolean(row.sensitive, 'item sensitive'),
		deleted: optionalBoolean(row.deleted, 'item deleted'),
		blocked_reason: optionalText(row.blocked_reason, 'item blocked_reason'),
		needs_daniel: optionalBoolean(row.needs_daniel, 'item needs_daniel'),
		resolved: optionalBoolean(row.resolved, 'item resolved'),
		question: optionalText(row.question, 'item question'),
		area_claim: optionalText(row.area_claim, 'item area_claim'),
		notes_log: optionalNotes(row.notes_log),
		...askFields(row),
		...(includeHomeFields ? homeFields(row) : {})
	};
	if (!includeHomeFields && row.stage !== undefined && isIncludedItem(item)) {
		item.stage = trackerStageSchema.safeParse(row.stage).data ?? null;
		item.planning = trackerPlanningSchema.safeParse(row.planning).data;
	}
	return item;
}

/** On Home an unknown status must not hide the item, or fail the whole list: it counts as open. */
function itemStatus(
	value: Tracker.TrackerRunDetailValue,
	includeHomeFields: boolean
): Pick<Tracker.TrackerItemRecord, 'status' | 'unknownStatus'> {
	if (includeHomeFields && typeof value === 'string' && !ITEM_STATUSES.has(value))
		return { status: 'open', unknownStatus: true };
	return { status: oneOf(value, ITEM_STATUSES, 'item status') as Tracker.TrackerItemStatus };
}

function askFields(
	row: Record<string, Tracker.TrackerRunDetailValue>
): Partial<Tracker.TrackerItemRecord> {
	const options = readHomeAskOptions(row.options as HomeAskInput);
	const confirm = readHomeAskConfirm(row.confirm as HomeAskInput);
	const askedAt = optionalTime(row.asked_at, 'item asked_at');
	return {
		...(options.length && { options }),
		...(options.length && confirm && { confirm }),
		...(askedAt && { askedAt }),
		...trackerAttachmentFields(row.attachments as TrackerAttachmentListingSource)
	};
}

const scheduleHold = z.object({
	reason: z.string().min(1).max(200),
	until: z.iso.datetime().nullable()
});

const mapCount = z.int().min(0).max(1_000_000).nullable();
const mapProgressSchema = z.object({
	done: mapCount,
	total: mapCount,
	working: mapCount,
	blocked: mapCount,
	checkedAt: z.iso.datetime().nullable(),
	error: z.string().nullable(),
	failedAt: z.iso.datetime().nullable()
});

function mapFields(
	row: Record<string, Tracker.TrackerRunDetailValue>
): Partial<Tracker.TrackerItemRecord> {
	const map = optionalText(row.map, 'item map');
	if (!map) return {};
	const mapProgress = mapProgressSchema.safeParse(row.mapProgress).data;
	return { map, ...(mapProgress && { mapProgress }) };
}

function homeFields(
	row: Record<string, Tracker.TrackerRunDetailValue>
): Partial<Tracker.TrackerItemRecord> {
	return {
		project: typeof row.project === 'string' ? row.project : null,
		kind: optionalText(row.kind, 'item kind'),
		parent: optionalText(row.parent, 'item parent'),
		computer: optionalText(row.computer, 'item computer'),
		model: optionalText(row.model, 'item model'),
		taskType: optionalText(row.task_type, 'item task_type'),
		occurrence: optionalTime(row.occurrence, 'item occurrence'),
		recurring: row.recurring === true || Boolean(row.every),
		remindAt: optionalTime(row.remind_at, 'item remind_at'),
		every: optionalText(row.every, 'item every'),
		parkedUntil: optionalTime(row.parked_until, 'item parked_until'),
		heldForReview: Boolean(row.review_status),
		scheduleOff: row.schedule_off === true || row.schedule_off === 1,
		scheduleHold: scheduleHold.safeParse(row.schedule_hold).data,
		priority: optionalText(row.priority, 'item priority'),
		owner: typeof row.owner === 'string' ? row.owner : null,
		launchRequested: Boolean(row.auto),
		launchToken: typeof row.auto === 'string' ? row.auto : null,
		answer: typeof row.answer === 'string' ? row.answer : null,
		answeredAt: optionalTime(row.answered_at, 'item answered_at'),
		stage: trackerStageSchema.safeParse(row.stage).data ?? null,
		planning: trackerPlanningSchema.safeParse(row.planning).data,
		...mapFields(row)
	};
}

function optionalNotes(
	value: Tracker.TrackerRunDetailValue
): Tracker.TrackerItemRecord['notes_log'] {
	if (value === undefined || value === null) return undefined;
	return asList(value, 'notes_log').map((note) => {
		const row = asRecord(note, 'note');
		return { at: requiredTime(row.at, 'note at'), text: requiredText(row.text, 'note text') };
	});
}
