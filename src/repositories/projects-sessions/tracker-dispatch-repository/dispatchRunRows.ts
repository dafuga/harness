// @harness-uid u_ksy76trvsj
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import type {
	TrackerRunReceipt,
	TrackerSessionEvidence
} from '../../../services/agents-providers/TrackerDispatcherService.types';
import { validLegacySession } from './dispatchLegacySession';
import type { TrackerPersistenceService } from '../../../services/projects-sessions/TrackerPersistenceService';
import type { TrackerStoredDispatchRun } from '../TrackerDispatchRepository.types';
import {
	assertRunVersion,
	dispatchRunColumns,
	dispatchRunExtraColumns,
	dispatchRunSignature,
	dispatchRunValues,
	localDispatchRows,
	reservationPrefix,
	toDispatchReceipt,
	writeDispatchReservation
} from './dispatchRunRowCodec';

export const legacyUnstarted = `r.state = 'queued' AND r.started_at IS NULL AND r.ended_at IS NULL
	AND r.tmux IS NULL AND r.session_name IS NULL AND r.session_id IS NULL
	AND r.watch_pane IS NULL AND r.exit_code IS NULL`;

export function assertLegacyDispatchRollbackSafe(database: SqliteDatabase): void {
	const blocker = database
		.prepare(
			`SELECT r.id, r.state FROM runs r
		JOIN meta m ON m.k = '${reservationPrefix}' || r.id
		WHERE r.state IN ('queued','running','verifying')
		OR (r.outcome = 'blocked' AND r.session_id IS NOT NULL)
		ORDER BY r.id LIMIT 1`
		)
		.get() as { id: number; state: string } | undefined;
	if (blocker)
		throw new DOMException(
			`Tracker rollback blocked by run ${blocker.id} (${blocker.state})`,
			'InvalidStateError'
		);
}

export function dispatchRunRows(
	database: SqliteDatabase,
	node: string,
	itemId: string
): TrackerRunReceipt[] {
	const local = localDispatchRows(
		database,
		'WHERE r.item_id = ? AND r.auto_token IS NOT NULL',
		itemId
	);
	const remote = database
		.prepare('SELECT * FROM remote_runs WHERE item_id = ? AND auto_token IS NOT NULL')
		.all(itemId) as TrackerStoredDispatchRun[];
	return [
		...local.map((row) => toDispatchReceipt(row, node)),
		...remote.map((row) => toDispatchReceipt(row, row.node))
	];
}

export function managedDispatchRuns(database: SqliteDatabase, node: string): TrackerRunReceipt[] {
	// Only a current answer can revive a finished block. Keep every active attempt.
	const where = `WHERE m.v IS NOT NULL AND (r.state IN ('queued','running','verifying')
		OR (r.outcome = 'blocked' AND EXISTS (SELECT 1 FROM items i
			WHERE i.id = r.item_id AND i.auto = r.auto_token AND i.deleted = 0
			AND i.status IN ('blocked','in_progress') AND i.resolved = 1 AND i.answered_at IS NOT NULL)))`;
	return localDispatchRows(database, where)
		.map((row) => toDispatchReceipt(row, node))
		.filter((row) => row.revision >= 0);
}

export function legacyDispatchRuns(database: SqliteDatabase, node: string, cutoff: number) {
	return localDispatchRows(
		database,
		`WHERE m.k IS NULL AND r.auto_token IS NOT NULL
		AND ((r.cli IN ('codex','claude') AND r.state IN ('running','verifying') AND r.tmux IS NOT NULL AND r.started_at IS NOT NULL)
			OR (${legacyUnstarted} AND r.queued_at <= ?))`,
		cutoff
	).map((row) => toDispatchReceipt(row, node));
}

export function adoptLegacyDispatchRun(
	store: TrackerPersistenceService,
	run: TrackerRunReceipt,
	session: TrackerSessionEvidence
): void {
	store.commitLocal(() => {
		const row = localDispatchRows(store.database, 'WHERE r.id = ? AND m.k IS NULL', run.id)[0];
		if (
			row &&
			row.tmux === run.tmux &&
			dispatchRunSignature(row) === dispatchRunSignature(run) &&
			validLegacySession(run, session)
		) {
			writeDispatchReservation(store, { ...run, revision: 0, host_session_id: session.id });
		}
		return { result: undefined };
	});
}

export function persistDispatchRun(
	store: TrackerPersistenceService,
	run: TrackerRunReceipt,
	node: string
): void {
	if (run.node !== node || run.revision < 0)
		throw new DOMException('Cannot write an unowned Tracker attempt', 'InvalidStateError');
	const previous = localDispatchRows(store.database, 'WHERE r.id = ?', run.id)[0];
	if (previous) assertRunVersion(toDispatchReceipt(previous, node), run);
	const fields = [...dispatchRunColumns, ...dispatchRunExtraColumns];
	const command = previous
		? `UPDATE runs SET ${fields.map((column) => `${column} = ?`).join(', ')} WHERE id = ?`
		: `INSERT INTO runs (${fields.join(', ')}, id) VALUES (${fields.map(() => '?').join(', ')}, ?)`;
	store.database
		.prepare(command)
		.run(...dispatchRunValues(run), ...dispatchRunExtraColumns.map((c) => run[c] ?? null), run.id);
	writeDispatchReservation(store, run);
}
