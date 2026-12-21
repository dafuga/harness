// @harness-uid u_g7kdpz7bel
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { hasRecoveryBrief } from '../tracker-native-runtime-service/trackerRecoveryHistory';
import type { TrackerItemValue } from '../../../utils/projects-sessions/normalizeTrackerItemFields.types';
import { trackerItemError } from '../../../utils/projects-sessions/trackerItemError';

export const trackerSessionItemPrefix = 'harness_tracker_session_item:';

function sessionRunId(sessionRun: TrackerItemValue): number | undefined {
	if (typeof sessionRun !== 'string' || !/^[1-9][0-9]{0,15}$/.test(sessionRun)) return undefined;
	const id = Number(sessionRun);
	return Number.isSafeInteger(id) ? id : undefined;
}

function runsTable(database: SqliteDatabase): boolean {
	return Boolean(
		database.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'runs'").get()
	);
}

/** A manual-session binding names a managed run of another item (the parent session). */
export function trackerSessionBindingValid(
	database: SqliteDatabase,
	itemId: string,
	sessionRun: TrackerItemValue
): boolean {
	const id = sessionRunId(sessionRun);
	if (id === undefined || !runsTable(database)) return false;
	return Boolean(
		database
			.prepare(`SELECT 1 FROM runs WHERE id = ? AND item_id <> ? AND tmux GLOB 'auto-*-r*'`)
			.get(id, itemId)
	);
}

/**
 * Starting work must leave the item recoverable: a managed run to resume, a brief the launcher
 * can relaunch from, or the live session that owns it recorded as its binding. An item already
 * in progress is unchanged by a repeated start, so it needs none of these.
 */
export function guardTrackerItemStart({
	database,
	item,
	sessionRun
}: {
	database: SqliteDatabase;
	item: TrackerItem;
	sessionRun: TrackerItemValue;
}): void {
	if (item.status === 'in_progress') return;
	if (runsTable(database)) {
		const managed = database.prepare('SELECT 1 FROM runs WHERE item_id = ? LIMIT 1').get(item.id);
		if (managed) return;
	}
	if (hasRecoveryBrief(item)) return;
	if (trackerSessionBindingValid(database, item.id, sessionRun)) return;
	throw trackerItemError(
		`cannot start ${item.id.slice(0, 6)}: item has no managed run, launch brief, or manual session binding. ` +
			`Add a brief with tracker note ${item.id} "<resume brief>", launch it with tracker launch, ` +
			'or start it from the session that owns the work.',
		409
	);
}

export function recordTrackerSessionItem(
	database: SqliteDatabase,
	itemId: string,
	sessionRun: TrackerItemValue
): void {
	const id = sessionRunId(sessionRun);
	if (id === undefined || !runsTable(database)) return;
	database
		.prepare(
			`INSERT OR IGNORE INTO meta(k, v)
		SELECT ?, ? FROM runs WHERE id = ? AND item_id <> ? AND tmux GLOB 'auto-*-r*'`
		)
		.run(`${trackerSessionItemPrefix}${id}:${itemId}`, itemId, id, itemId);
}
