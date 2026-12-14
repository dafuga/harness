// @harness-uid u_xba7ieg4je
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import { trackerAskOptions } from '../../../utils/projects-sessions/trackerAskOptions';
import type { TrackerItemReadRepository } from '../TrackerItemReadRepository';
import type { TrackerItemRow } from '../TrackerItemReadRepository.types';
import { trackerAskAge } from './serializeTrackerItem';
import { trackerAnswerFields } from './trackerAnswerFields';
import { TrackerItemReadError } from './TrackerItemReadError';

const identity = 'id, title, status, agent, parent, updated_at, kind, due';
const reminders =
	"owner, project, nullif(auto, '') AS auto, nullif(every, '') AS every, nullif(remind_at, '') AS remind_at";
const work = `nullif(computer, '') AS computer, needs_daniel, resolved, question, options,
	created_at, clocks, chief_answer IS NOT NULL AS chief_answer, chief_review`;

/** Keep the same list order and change stamp, without reading documents or the note journal. */
export function readHomeItems(database: SqliteDatabase, remindersOnly: boolean) {
	const columns = remindersOnly ? reminders : work;
	const rows = database
		.prepare(
			`SELECT ${identity}, ${columns} FROM items WHERE deleted = 0 AND title IS NOT NULL
		 AND CAST(coalesce(sensitive, 0) AS INTEGER) = 0 AND status <> 'ignored' ORDER BY (due IS NULL), due, created_at`
		)
		.all() as TrackerItemRow[];
	if (remindersOnly) return rows;
	return rows.map(workItem);
}

/** The fields that decide card placement and the current task of each agent. */
function workItem(row: TrackerItemRow) {
	const { id, title, status, agent, parent, updated_at, kind, due, computer } = row;
	const { resolved, review_status } = trackerAnswerFields(row);
	const options = trackerAskOptions(row.options);
	const ask = options.length && row.needs_daniel && !row.resolved;
	return {
		id,
		title,
		status,
		agent,
		parent,
		updated_at,
		kind,
		due,
		computer,
		review_status,
		...(row.needs_daniel && { needs_daniel: true, resolved, question: row.question, options }),
		...(ask && { asked_at: trackerAskAge(row, 0).asked_at })
	};
}

const detailFields = [
	'id',
	'title',
	'status',
	'updated_at',
	'kind',
	'agent',
	'parent',
	'project',
	'owner',
	'due',
	'priority',
	'blocked_reason',
	'area_claim',
	'needs_daniel',
	'resolved',
	'question',
	'options',
	'asked_at',
	'confirm',
	'attachments',
	'answer',
	'answered_at',
	'review_status',
	'sensitive',
	'deleted',
	'computer',
	'model',
	'task_type',
	'stage',
	'parked_until',
	'remind_at',
	'auto',
	'schedule_hold',
	'schedule_off',
	'every',
	'notes_log'
] as const;

/** Only the exact items selected for one board page or the agent cards and their chat. */
export function readHomeDetails(items: TrackerItemReadRepository, ids: string) {
	const keys = ids.split(',');
	if (keys.length > 100 || keys.some((id) => !/^[a-z0-9-]{1,200}$/i.test(id)))
		throw new TrackerItemReadError('Invalid Home selection');
	return keys.map((id) => {
		const item = items.getStored(id);
		if (item.deleted) throw new TrackerItemReadError('Home selection changed', 409);
		return Object.fromEntries(detailFields.map((key) => [key, item[key]]));
	});
}
