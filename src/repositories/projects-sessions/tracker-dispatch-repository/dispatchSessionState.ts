// @harness-uid u_ksy76trvsj
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import type { TrackerDispatchRepositoryOptions } from '../TrackerDispatchRepository.types';

export function hasUnmanagedSession(
	db: SqliteDatabase,
	itemId: string,
	options: TrackerDispatchRepositoryOptions
): boolean {
	const now = options.now?.() ?? Date.now();
	const recent = now - (options.policy?.maxRunMinutes ?? 480) * 60_000;
	return Boolean(
		db
			.prepare(
				"SELECT 1 FROM runs WHERE item_id = ? AND (auto_token IS NULL OR state = 'observed') AND state IN ('queued','running','verifying','observed') LIMIT 1"
			)
			.get(itemId) ??
		db
			.prepare(
				"SELECT 1 FROM remote_runs WHERE item_id = ? AND (auto_token IS NULL OR state = 'observed') AND state IN ('queued','running','verifying','observed') AND coalesce(resumed_at, started_at, queued_at, 0) >= ? LIMIT 1"
			)
			.get(itemId, recent)
	);
}
