import { applyChangeOnce } from '@dafuga01/factory-runtime/modules/applyChangeOnce';
import type {
	ComputerModeDecision,
	ComputerModeRequest,
	ComputerModeSuccess,
	ComputerOperatingMode,
	ComputerProjectionRow,
	ComputerWorkAdmission,
	MachineSampleRow,
	StoredModeSummary
} from './computerMode.types';
import {
	buildComputerProjections,
	parseComputerSample,
	readComputerWorkload,
	readModeReceipt,
	resolveNextComputerMode
} from './computerModeSample';

const applyMode = applyChangeOnce({ revision: 'required', journalPrefix: '', fence: false });
const MODE_COLUMNS =
	'computer_id, project, mode, revision, active_agents, active_tests, updated_at, updated_by';

const schemaSql = `CREATE TABLE IF NOT EXISTS computer_modes(computer_id TEXT PRIMARY KEY, project TEXT NOT NULL, mode TEXT NOT NULL, revision INTEGER NOT NULL, active_agents INTEGER NOT NULL DEFAULT 0, active_tests INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL, updated_by TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS computer_mode_receipts(request_id TEXT PRIMARY KEY, payload_hash TEXT NOT NULL, decision_json TEXT NOT NULL, recorded_at INTEGER NOT NULL);`;

export function ensureComputerModeSchema(sql: SqlStorage): void {
	sql.exec(schemaSql);
}

/** Apply pause, drain, or resume atomically with idempotency and revision checks. */
export function applyComputerModeChange(
	storage: DurableObjectStorage,
	req: ComputerModeRequest,
	meta: { actor: string; now: number }
): ComputerModeDecision {
	return storage.transactionSync(() => {
		const { sql } = storage;
		ensureComputerModeSchema(sql);
		const hash = JSON.stringify([req.computerId, req.project, req.mode, req.revision]);
		let snapshot: ReturnType<typeof readMode> | undefined;
		const result = applyMode(
			{ id: req.requestId, hash, expectedRevision: req.revision, payload: req },
			{
				find: (key) => readModeReceipt(sql, key),
				read() {
					snapshot = readMode(sql, req.computerId);
					return { state: snapshot, revision: snapshot.current?.revision ?? 0 };
				},
				write: ({ answer, state }) => persistDecision(sql, answer, state.workload, meta, hash)
			},
			planMode
		);
		if (result.applied || result.reason === 'duplicate') return result.answer;
		if (result.reason === 'unconfirmed') throw result.cause;
		if (result.reason === 'id-reused')
			return {
				ok: false,
				status: 409,
				code: 'IDEMPOTENCY_CONFLICT',
				error: 'Request id was already used with different parameters'
			};
		return modeRefusal(snapshot?.machine, snapshot?.current, req.project);
	});
}

function readMode(sql: SqlStorage, id: string) {
	const machine = sql
		.exec<MachineSampleRow>('SELECT node, sample, updated_at FROM machines WHERE node = ?', id)
		.toArray()[0];
	const current = sql
		.exec<StoredModeSummary>(`SELECT ${MODE_COLUMNS} FROM computer_modes WHERE computer_id = ?`, id)
		.toArray()[0];
	const workload = readComputerWorkload(parseComputerSample(machine?.sample ?? ''));
	return { machine, current, workload };
}

function planMode(state: ReturnType<typeof readMode>, input: ComputerModeRequest) {
	const { machine, current, workload } = state;
	if (!machine || (current && current.project !== input.project))
		return { ok: false, why: 'unavailable' } as const;
	const mode = resolveNextComputerMode(input.mode, workload.activeAgents, workload.activeTests);
	const answer: ComputerModeSuccess = {
		computerId: input.computerId,
		project: input.project,
		requestId: input.requestId,
		mode,
		previousMode: current?.mode ?? 'active',
		revision: input.revision + 1,
		ok: true,
		idempotentReplay: false,
		acceptedForDelivery: true
	};
	return { ok: true, state, answer } as const;
}

function modeRefusal(
	machine: MachineSampleRow | undefined,
	current: StoredModeSummary | undefined,
	project: string
): ComputerModeDecision {
	if (!machine)
		return { ok: false, status: 404, code: 'UNKNOWN_COMPUTER', error: 'Unknown computer' };
	if (current && current.project !== project)
		return { ok: false, status: 403, code: 'UNAUTHORIZED', error: 'Project scope mismatch' };
	return {
		ok: false,
		status: 409,
		code: 'REVISION_CONFLICT',
		error: 'Write revision does not match current revision',
		mode: current?.mode ?? 'active',
		revision: current?.revision ?? 0
	};
}

function persistDecision(
	sql: SqlStorage,
	answer: ComputerModeSuccess,
	state: ReturnType<typeof readComputerWorkload>,
	meta: { actor: string; now: number },
	hash: string
) {
	sql.exec(
		`INSERT OR REPLACE INTO computer_modes(${MODE_COLUMNS}) VALUES (?,?,?,?,?,?,?,?)`,
		answer.computerId,
		answer.project,
		answer.mode,
		answer.revision,
		state.activeAgents,
		state.activeTests,
		meta.now,
		meta.actor
	);
	sql.exec(
		'INSERT INTO computer_mode_receipts(request_id,payload_hash,decision_json,recorded_at) VALUES (?,?,?,?)',
		answer.requestId,
		hash,
		JSON.stringify(answer),
		meta.now
	);
	return { revision: answer.revision };
}

const MODE_EXISTS_SQL = "SELECT 1 FROM sqlite_master WHERE type='table' AND name='computer_modes'";

function hasComputerModeTable(sql: SqlStorage): boolean {
	return sql.exec(MODE_EXISTS_SQL).toArray().length > 0;
}

/** Update active workloads for a computer and auto-pause a draining computer once idle. */
export function reconcileDrainingComputer(
	storage: DurableObjectStorage,
	input: { computerId: string; activeAgents: number; activeTests: number; now: number }
): ComputerOperatingMode | null {
	return storage.transactionSync(() => reconcileDrainingComputerSql(storage.sql, input));
}

/** Same-transaction SQL helper for reconciling draining mode on machine telemetry reports. */
export function reconcileDrainingComputerSql(
	sql: SqlStorage,
	input: {
		computerId: string;
		activeAgents: number | null;
		activeTests: number | null;
		now: number;
	}
): ComputerOperatingMode | null {
	if (!hasComputerModeTable(sql)) return null;
	const existing = sql
		.exec<
			StoredModeSummary & { active_agents: number; active_tests: number }
		>(`SELECT ${MODE_COLUMNS} FROM computer_modes WHERE computer_id = ?`, input.computerId)
		.toArray()[0];
	if (!existing) return null;
	const activeAgents = input.activeAgents ?? existing.active_agents;
	const activeTests = input.activeTests ?? existing.active_tests;
	const drained = existing.mode === 'draining' && activeAgents === 0 && activeTests === 0;
	const nextMode: ComputerOperatingMode = drained ? 'paused' : existing.mode;
	const nextRevision = drained ? existing.revision + 1 : existing.revision;
	sql.exec(
		`UPDATE computer_modes SET mode=?, revision=?, active_agents=?, active_tests=?, updated_at=? WHERE computer_id=?`,
		nextMode,
		nextRevision,
		activeAgents,
		activeTests,
		input.now,
		input.computerId
	);
	return nextMode;
}

/** Check whether a computer may accept a new agent or test slot. */
export function canAcceptComputerWork(sql: SqlStorage, computerId: string): ComputerWorkAdmission {
	if (!hasComputerModeTable(sql)) return { allowed: true, mode: 'active' };
	const row = sql
		.exec<
			Pick<StoredModeSummary, 'mode'>
		>('SELECT mode FROM computer_modes WHERE computer_id = ?', computerId)
		.toArray()[0];
	const mode: ComputerOperatingMode = row?.mode ?? 'active';
	if (mode === 'draining') return { allowed: false, mode, code: 'COMPUTER_DRAINING' };
	if (mode === 'paused') return { allowed: false, mode, code: 'COMPUTER_PAUSED' };
	return { allowed: true, mode };
}

/** Project every known computer with its workload, mode and active timers. */
export function projectComputers(
	sql: SqlStorage,
	options: { now: number; project?: string; offlineThresholdMs?: number }
): ComputerProjectionRow[] {
	ensureComputerModeSchema(sql);
	const machines = sql
		.exec<MachineSampleRow>('SELECT node, sample, updated_at FROM machines ORDER BY node')
		.toArray();
	const modeRows = sql
		.exec<StoredModeSummary>(`SELECT ${MODE_COLUMNS} FROM computer_modes`)
		.toArray();
	return buildComputerProjections(sql, machines, modeRows, options);
}
