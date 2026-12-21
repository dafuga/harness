// @harness-uid u_ksy76trvsj
import { createHash } from 'node:crypto';
import type { SqliteDatabase, SqliteValue } from '../../../core/development-tooling/sqliteTypes';
import type { TrackerRunReceipt } from '../../../services/agents-providers/TrackerDispatcherService.types';
import type { TrackerPersistenceService } from '../../../services/projects-sessions/TrackerPersistenceService';
import type {
	TrackerRunReservation,
	TrackerStoredDispatchRun
} from '../TrackerDispatchRepository.types';

export const dispatchRunColumns = [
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

export const dispatchRunExtraColumns = [
	'tmux',
	'source_repo',
	'session_name',
	'task_type'
] as const; // Not signed.
export const reservationPrefix = 'harness_dispatch_run:';

export function localDispatchRows(
	database: SqliteDatabase,
	where: string,
	...bindings: SqliteValue[]
) {
	return database
		.prepare(
			`SELECT r.*, m.v AS reservation FROM runs r
		LEFT JOIN meta m ON m.k = '${reservationPrefix}' || r.id ${where} ORDER BY r.id`
		)
		.all(...bindings) as TrackerStoredDispatchRun[];
}

export function toDispatchReceipt(row: TrackerStoredDispatchRun, node: string): TrackerRunReceipt {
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
	return reservation.signature === dispatchRunSignature(row) ? reservation : undefined;
}

export function writeDispatchReservation(
	store: TrackerPersistenceService,
	run: TrackerRunReceipt
): void {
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
		signature: dispatchRunSignature(run)
	};
	store.writeMeta({ [reservationPrefix + run.id]: JSON.stringify(metadata) });
}

export function assertRunVersion(version: TrackerRunReceipt, run: TrackerRunReceipt) {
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

export function dispatchRunValues(
	run: TrackerStoredDispatchRun | TrackerRunReceipt
): SqliteValue[] {
	return dispatchRunColumns.map((column) =>
		column === 'pinned' ? Number(Boolean(run.pinned)) : (run[column] ?? null)
	);
}

export function dispatchRunSignature(run: TrackerStoredDispatchRun | TrackerRunReceipt): string {
	return createHash('sha256')
		.update(JSON.stringify(dispatchRunValues(run)))
		.digest('hex');
}
