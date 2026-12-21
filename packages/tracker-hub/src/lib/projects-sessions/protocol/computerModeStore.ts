import type {
	ComputerModeDecision,
	ComputerModeRequest,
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
		const payloadKey = JSON.stringify([req.computerId, req.project, req.mode, req.revision]);
		const replayed = readModeReceipt(sql, req.requestId, payloadKey);
		if (replayed) return replayed;
		const machine = sql
			.exec<MachineSampleRow>(
				'SELECT node, sample, updated_at FROM machines WHERE node = ?',
				req.computerId
			)
			.toArray()[0];
		if (!machine)
			return { ok: false, status: 404, code: 'UNKNOWN_COMPUTER', error: 'Unknown computer' };
		return commitModeChange(sql, { req, meta, machine, payloadKey });
	});
}

function commitModeChange(
	sql: SqlStorage,
	ctx: {
		req: ComputerModeRequest;
		meta: { actor: string; now: number };
		machine: MachineSampleRow;
		payloadKey: string;
	}
): ComputerModeDecision {
	const { req, meta, machine, payloadKey } = ctx;
	const existing = sql
		.exec<StoredModeSummary>(
			`SELECT ${MODE_COLUMNS} FROM computer_modes WHERE computer_id = ?`,
			req.computerId
		)
		.toArray()[0];
	if (existing && existing.project !== req.project)
		return { ok: false, status: 403, code: 'UNAUTHORIZED', error: 'Project scope mismatch' };
	const currentMode: ComputerOperatingMode = existing?.mode ?? 'active';
	const currentRevision = existing?.revision ?? 0;
	if (req.revision !== currentRevision) {
		const error = 'Write revision does not match current revision';
		return {
			ok: false,
			status: 409,
			code: 'REVISION_CONFLICT',
			error,
			mode: currentMode,
			revision: currentRevision
		};
	}
	const workload = readComputerWorkload(parseComputerSample(machine.sample));
	const nextMode = resolveNextComputerMode(req.mode, workload.activeAgents, workload.activeTests);
	return persistDecision(sql, {
		req,
		meta,
		payloadKey,
		currentMode,
		nextMode,
		revision: currentRevision + 1,
		...workload
	});
}

function persistDecision(
	sql: SqlStorage,
	p: {
		req: ComputerModeRequest;
		meta: { actor: string; now: number };
		payloadKey: string;
		currentMode: ComputerOperatingMode;
		nextMode: ComputerOperatingMode;
		revision: number;
		activeAgents: number;
		activeTests: number;
	}
): ComputerModeDecision {
	sql.exec(
		`INSERT OR REPLACE INTO computer_modes(${MODE_COLUMNS}) VALUES (?,?,?,?,?,?,?,?)`,
		p.req.computerId,
		p.req.project,
		p.nextMode,
		p.revision,
		p.activeAgents,
		p.activeTests,
		p.meta.now,
		p.meta.actor
	);
	const decision: ComputerModeDecision = {
		ok: true,
		computerId: p.req.computerId,
		project: p.req.project,
		mode: p.nextMode,
		previousMode: p.currentMode,
		revision: p.revision,
		idempotentReplay: false,
		acceptedForDelivery: true,
		requestId: p.req.requestId
	};
	sql.exec(
		'INSERT INTO computer_mode_receipts(request_id,payload_hash,decision_json,recorded_at) VALUES (?,?,?,?)',
		p.req.requestId,
		p.payloadKey,
		JSON.stringify(decision),
		p.meta.now
	);
	return decision;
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
