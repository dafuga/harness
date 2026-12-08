// @harness-uid u_kw7hf3onif
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { openSqlite } from '../../../adapters/development-tooling/openSqlite';
import { isTrackerWorkerClient } from '../../../adapters/projects-sessions/tracker-tmux-adapter/trackerWorkerClient';
import { loadTrackerNodeConfig } from '../../../services/projects-sessions/tracker-node-service/trackerNodeConfig';
import { selectedTrackerConfig } from '../../projects-sessions/tracker-command/runNativeTracker';

const reviewKeys = [
	'question',
	'answer',
	'answered_by',
	'resolved',
	'needs_daniel',
	'chief_review',
	'chief_answer'
] as const;

/** How long one read waits for a tracker write to let go of the database, in milliseconds. */
const lockWaitMs = 3000;

/**
 * Read chronological review-related op fields for one tracker item from the local tracker SQLite
 * replica, read-only. Returns an empty list when no local database is configured or its file is
 * absent. Waits up to `waitMs` for a tracker write to finish, and throws when the database that
 * is there still cannot be read: a failed read is not an empty history.
 */
export function readLocalTrackerPlanHistory(
	itemId: string,
	databasePath?: string,
	waitMs = lockWaitMs
): Record<string, unknown>[] {
	const dbPath = databasePath ?? localTrackerDatabase();
	if (!dbPath || !existsSync(dbPath)) return [];
	let db: ReturnType<typeof openSqlite> | undefined;
	try {
		db = openSqlite(dbPath, true);
		db.exec(`PRAGMA busy_timeout = ${Math.max(0, Math.trunc(waitMs))}`);
		const rows = db
			.prepare('SELECT fields FROM ops WHERE item_id = ? ORDER BY hlc')
			.all(itemId) as { fields: string }[];
		return rows.flatMap((row) => extractReviewOp(row.fields));
	} finally {
		db?.close();
	}
}

/**
 * Attach local tracker op history to a `tracker show` record when it does not already carry one.
 * A read that failed leaves no history and names its cause in `historyUnread`.
 */
export function attachLocalTrackerPlanHistory(
	record: Record<string, unknown>,
	databasePath?: string,
	waitMs?: number
): Record<string, unknown> {
	if (typeof record.id !== 'string' || record.history !== undefined) return record;
	try {
		const history = readLocalTrackerPlanHistory(record.id, databasePath, waitMs);
		return history.length ? { ...record, history } : record;
	} catch (error) {
		return { ...record, historyUnread: error instanceof Error ? error.message : String(error) };
	}
}

/** Pure: why a record's local history could not be read, or undefined when it was read. */
export function unreadPlanHistory(record: unknown): string | undefined {
	const cause = record && typeof record === 'object' ? Reflect.get(record, 'historyUnread') : null;
	return typeof cause === 'string' && cause ? cause : undefined;
}

function localTrackerDatabase(): string | undefined {
	const configHome = process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config');
	const fallback = join(configHome, 'harness', 'tracker.json');
	for (const path of [selectedTrackerConfig(), fallback]) {
		if (!path) continue;
		try {
			const config = loadTrackerNodeConfig(path);
			if ('database' in config && !isTrackerWorkerClient(config)) return config.database;
		} catch {
			// Try the next candidate config path.
		}
	}
	return undefined;
}

function extractReviewOp(rawFields: string): Record<string, unknown>[] {
	try {
		const parsed = JSON.parse(rawFields) as Record<string, unknown>;
		if (!parsed || typeof parsed !== 'object') return [];
		const entry: Record<string, unknown> = {};
		let matched = false;
		for (const key of reviewKeys) {
			if (Object.prototype.hasOwnProperty.call(parsed, key)) {
				entry[key] = parsed[key];
				matched = true;
			}
		}
		return matched ? [entry] : [];
	} catch {
		return [];
	}
}
