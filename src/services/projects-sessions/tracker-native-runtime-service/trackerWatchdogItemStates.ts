// @harness-uid u_bl6xl2h4a3
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import type { StoredState, WatchdogItemState } from './trackerWatchdogItemStates.types';

/**
 * Looks up the active state of each item an alert pass names, once per item. A hub keeps
 * thousands of alerts, so loading each item with its notes cost seconds per pass.
 */
export function watchdogItemStates(database: SqliteDatabase) {
	const query = database.prepare('SELECT status, blocked_reason, deleted FROM items WHERE id = ?');
	const seen = new Map<string, WatchdogItemState | undefined>();
	return (id: string): WatchdogItemState | undefined => {
		if (!seen.has(id)) seen.set(id, activeState(query.get(id) as StoredState | undefined));
		return seen.get(id);
	};
}

function activeState(row: StoredState | undefined): WatchdogItemState | undefined {
	if (!row || row.deleted || row.status === 'done' || row.status === 'ignored') return undefined;
	return {
		status: row.status,
		blocked_reason: row.status === 'blocked' ? row.blocked_reason : null
	};
}
