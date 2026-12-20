// @harness-uid u_ksy76trvsj
import { createHash } from 'node:crypto';
import type { SqliteDatabase, SqliteValue } from '../../../core/development-tooling/sqliteTypes';
import type {
	TrackerRunReceipt,
	TrackerSessionEvidence
} from '../../../services/agents-providers/TrackerDispatcherService.types';
import { validLegacySession } from './dispatchLegacySession';
import type { TrackerPersistenceService } from '../../../services/projects-sessions/TrackerPersistenceService';
import type {
	TrackerRunReservation,
	TrackerStoredDispatchRun
} from '../TrackerDispatchRepository.types';

const columns = [
	'item_id',
	'auto_token',
	'attempt',
	'rung',
	'cli',
	'model',
	'effort',
	'pinned',
	'kind',
	'project',
	'reason',
	'state',
	'outcome',
	'failure_reason',
	'queued_at',
	'started_at',
	'ended_at',
	'resumed_at',
	'eta_at',
	'kill_at',
	'session_id',
	'exit_code',
	'escalated_from',
	'redone_by',
	'input_tokens',
	'output_tokens',
	'cache_read_tokens',
	'cache_write_tokens',
	'cost_usd',
	'credits_balance'
] as const;
const extra = ['tmux', 'source_repo', 'session_name', 'task_type'] as const; // Not signed.
const reservationPrefix = 'harness_dispatch_run:';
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
	const local = localRows(database, 'WHERE r.item_id = ? AND r.auto_token IS NOT NULL', itemId);
	const remote = database
		.prepare('SELECT * FROM remote_runs WHERE item_id = ? AND auto_token IS NOT NULL')
		.all(itemId) as TrackerStoredDispatchRun[];
	return [
		...local.map((row) => receipt(row, node)),
		...remote.map((row) => receipt(row, row.node))
	];
}

export function managedDispatchRuns(database: SqliteDatabase, node: string): TrackerRunReceipt[] {
	// Only a current answer can revive a finished block. Keep every active attempt.
	const where = `WHERE m.v IS NOT NULL AND (r.state IN ('queued','running','verifying')
		OR (r.outcome = 'blocked' AND EXISTS (SELECT 1 FROM items i
			WHERE i.id = r.item_id AND i.auto = r.auto_token AND i.deleted = 0
			AND i.status IN ('blocked','in_progress') AND i.resolved = 1 AND i.answered_at IS NOT NULL)))`;
	return localRows(database, where)
		.map((row) => receipt(row, node))
		.filter((row) => row.revision >= 0);
}

export function legacyDispatchRuns(database: SqliteDatabase, node: string, cutoff: number) {
	return localRows(
		database,
		`WHERE m.k IS NULL AND r.auto_token IS NOT NULL
		AND ((r.cli IN ('codex','claude') AND r.state IN ('running','verifying') AND r.tmux IS NOT NULL AND r.started_at IS NOT NULL)
			OR (${legacyUnstarted} AND r.queued_at <= ?))`,
		cutoff
	).map((row) => receipt(row, node));
}

export function adoptLegacyDispatchRun(
	store: TrackerPersistenceService,
	run: TrackerRunReceipt,
	session: TrackerSessionEvidence
): void {
	store.commitLocal(() => {
		const row = localRows(store.database, 'WHERE r.id = ? AND m.k IS NULL', run.id)[0];
		if (
			row &&
			row.tmux === run.tmux &&
			signature(row) === signature(run) &&
			validLegacySession(run, session)
		) {
			writeReservation(store, { ...run, revision: 0, host_session_id: session.id });
		}
		return { result: undefined };
	});
}

function localRows(database: SqliteDatabase, where: string, ...bindings: SqliteValue[]) {
	return database
		.prepare(
			`SELECT r.*, m.v AS reservation FROM runs r
		LEFT JOIN meta m ON m.k = '${reservationPrefix}' || r.id ${where} ORDER BY r.id`
		)
		.all(...bindings) as TrackerStoredDispatchRun[];
}

function receipt(row: TrackerStoredDispatchRun, node: string): TrackerRunReceipt {
	const fields = { ...row };
	delete fields.reservation;
	return {
		...fields,
		node,
		pinned: Boolean(row.pinned),
		...reservationFields(row)
	};
}

function reservationFields(row: TrackerStoredDispatchRun) {
	const {
		launch_source = 'manual',
		dispatch_at,
		startupPhase = null,
		startupPhaseAt = null,
		verificationFor,
		hostSessionId,
		revision = -1
	} = readReservation(row) ?? ({} as TrackerRunReservation);
	return {
		launch_source,
		dispatch_at,
		startup_phase: startupPhase,
		startup_phase_at: startupPhaseAt,
		verificationFor,
		host_session_id: hostSessionId,
		revision
	};
}

function readReservation(row: TrackerStoredDispatchRun): TrackerRunReservation | undefined {
	if (!row.reservation) return undefined;
	const reservation = JSON.parse(row.reservation) as TrackerRunReservation;
	return reservation.signature === signature(row) ? reservation : undefined;
}

export function persistDispatchRun(
	store: TrackerPersistenceService,
	run: TrackerRunReceipt,
	node: string
): void {
	if (run.node !== node || run.revision < 0)
		throw new DOMException('Cannot write an unowned Tracker attempt', 'InvalidStateError');
	const previous = localRows(store.database, 'WHERE r.id = ?', run.id)[0];
	if (previous) assertRunVersion(receipt(previous, node), run);
	const fields = [...columns, ...extra];
	const command = previous
		? `UPDATE runs SET ${fields.map((column) => `${column} = ?`).join(', ')} WHERE id = ?`
		: `INSERT INTO runs (${fields.join(', ')}, id) VALUES (${fields.map(() => '?').join(', ')}, ?)`;
	store.database.prepare(command).run(...values(run), ...extra.map((c) => run[c] ?? null), run.id);
	writeReservation(store, run);
}

function writeReservation(store: TrackerPersistenceService, run: TrackerRunReceipt): void {
	const { revision, launch_source, dispatch_at, startup_phase, startup_phase_at, verificationFor } =
		run;
	const metadata = {
		revision,
		launch_source,
		dispatch_at,
		startupPhase: startup_phase ?? undefined,
		startupPhaseAt: startup_phase_at ?? undefined,
		verificationFor,
		hostSessionId: run.host_session_id,
		signature: signature(run)
	};
	store.writeMeta({ [reservationPrefix + run.id]: JSON.stringify(metadata) });
}

function assertRunVersion(version: TrackerRunReceipt, run: TrackerRunReceipt) {
	if (
		version.revision < 0 ||
		run.revision !== version.revision + 1 ||
		run.item_id !== version.item_id ||
		run.auto_token !== version.auto_token ||
		run.attempt !== version.attempt
	) {
		throw new DOMException('Tracker attempt version changed', 'InvalidStateError');
	}
}

function values(run: TrackerStoredDispatchRun | TrackerRunReceipt): SqliteValue[] {
	return columns.map((column) =>
		column === 'pinned' ? Number(Boolean(run.pinned)) : (run[column] ?? null)
	);
}

function signature(run: TrackerStoredDispatchRun | TrackerRunReceipt): string {
	return createHash('sha256')
		.update(JSON.stringify(values(run)))
		.digest('hex');
}
