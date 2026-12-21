import type {
	ComputerModeDecision,
	ComputerOperatingMode,
	ComputerProjectionRow,
	ComputerStatusLabel,
	ComputerWorkloadPart,
	JobOwnerRow,
	MachineSampleRow,
	ParsedComputerWorkload,
	ReceiptRow,
	StoredModeSummary
} from './computerMode.types';

const DEFAULT_OFFLINE_MS = 60_000;

export function readModeReceipt(
	sql: SqlStorage,
	requestId: string,
	payloadKey: string
): ComputerModeDecision | null {
	const row = sql
		.exec<ReceiptRow>(
			'SELECT payload_hash, decision_json FROM computer_mode_receipts WHERE request_id = ?',
			requestId
		)
		.toArray()[0];
	if (!row) return null;
	if (row.payload_hash !== payloadKey) {
		return {
			ok: false,
			status: 409,
			code: 'IDEMPOTENCY_CONFLICT',
			error: 'Request id was already used with different parameters'
		};
	}
	return { ...(JSON.parse(row.decision_json) as ComputerModeDecision), idempotentReplay: true };
}

export function parseComputerSample(raw: string): Record<string, unknown> {
	try {
		const parsed = JSON.parse(raw) as unknown;
		return isRecord(parsed) ? parsed : {};
	} catch {
		return {};
	}
}

export function readComputerWorkload(sample: Record<string, unknown>): ParsedComputerWorkload {
	const activeAgents = readNonNegInt(sample.activeAgents ?? sample.agents) ?? 0;
	const activeTests = readNonNegInt(sample.activeTests ?? sample.testsRunning) ?? 0;
	const testLimit = readNonNegInt(sample.testSlotLimit ?? sample.testLimit);
	const rawParts = Array.isArray(sample.testParts) ? sample.testParts : [];
	const testParts: ComputerWorkloadPart[] = rawParts
		.filter(
			(entry): entry is Record<string, unknown> => isRecord(entry) && typeof entry.id === 'string'
		)
		.map((entry) => ({
			id: String(entry.id),
			...(typeof entry.role === 'string' ? { role: entry.role } : {}),
			...(typeof entry.status === 'string' ? { status: entry.status } : {})
		}));
	return { activeAgents, activeTests, testLimit, testParts };
}

/** Build typed computer projection rows from stored telemetry, modes and timer leases. */
export function buildComputerProjections(
	sql: SqlStorage,
	machines: readonly MachineSampleRow[],
	modeRows: readonly StoredModeSummary[],
	options: { now: number; project?: string; offlineThresholdMs?: number }
): ComputerProjectionRow[] {
	const threshold = options.offlineThresholdMs ?? DEFAULT_OFFLINE_MS;
	const modes = new Map(modeRows.map((row) => [row.computer_id, row]));
	const timers = readTimerOwners(sql, options.now);
	return machines.flatMap((machine) => {
		const row = buildRow(machine, modes.get(machine.node), timers, {
			now: options.now,
			threshold
		});
		return options.project && row.project !== options.project ? [] : [row];
	});
}

function buildRow(
	machine: MachineSampleRow,
	modeRow: StoredModeSummary | undefined,
	timers: Map<string, string[]>,
	clock: { now: number; threshold: number }
): ComputerProjectionRow {
	const sample = parseComputerSample(machine.sample);
	const workload = readComputerWorkload(sample);
	const lastSeenAt = readTimestamp(sample.at, machine.updated_at);
	const online = lastSeenAt !== null && clock.now - lastSeenAt <= clock.threshold;
	const mode: ComputerOperatingMode = modeRow?.mode ?? 'active';
	const load = isRecord(sample.load) ? sample.load : sample;
	return {
		id: machine.node,
		project: modeRow?.project ?? readOptionalString(sample.project),
		status: resolveStatus(online, mode),
		mode,
		revision: modeRow?.revision ?? 0,
		online,
		lastSeenAt,
		load: {
			cpu: readNumber(load.cpu),
			memory: readNumber(load.memory),
			disk: readNumber(load.disk)
		},
		activeAgents: workload.activeAgents,
		activeTests: workload.activeTests,
		testSlots: { used: workload.activeTests, limit: workload.testLimit },
		testParts: workload.testParts,
		timersOwned: timers.get(machine.node) ?? []
	};
}

function readTimerOwners(sql: SqlStorage, now: number): Map<string, string[]> {
	const map = new Map<string, string[]>();
	const table = sql
		.exec("SELECT name FROM sqlite_master WHERE type='table' AND name='job_owners'")
		.toArray();
	if (!table.length) return map;
	const rows = sql
		.exec<JobOwnerRow>(
			"SELECT job, holder FROM job_owners WHERE owner='mac' AND holder!='' AND expires>?",
			now
		)
		.toArray();
	for (const row of rows) {
		const list = map.get(row.holder) ?? [];
		list.push(row.job);
		map.set(row.holder, list);
	}
	return map;
}

export function resolveNextComputerMode(
	action: 'pause' | 'drain' | 'resume',
	activeAgents: number,
	activeTests: number
): ComputerOperatingMode {
	if (action === 'resume') return 'active';
	if (action === 'pause') return 'paused';
	return activeAgents === 0 && activeTests === 0 ? 'paused' : 'draining';
}

export function resolveStatus(online: boolean, mode: ComputerOperatingMode): ComputerStatusLabel {
	if (!online) return 'offline';
	if (mode === 'paused') return 'paused';
	if (mode === 'draining') return 'draining';
	return 'online';
}

function readOptionalString(value: unknown): string | null {
	return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function readTimestamp(value: unknown, fallback: number): number | null {
	if (typeof value === 'number' && Number.isFinite(value)) return value;
	return Number.isFinite(fallback) ? fallback : null;
}

function readNumber(value: unknown): number | null {
	return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function readNonNegInt(value: unknown): number | null {
	return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

/** Return explicitly reported workload counts, or null when a sample omits both. */
export function readReportedWorkload(
	sample: Readonly<Record<string, unknown>>
): { activeAgents: number | null; activeTests: number | null } | null {
	const activeAgents = readNonNegInt(sample.activeAgents ?? sample.agents);
	const activeTests = readNonNegInt(sample.activeTests ?? sample.testsRunning);
	if (activeAgents === null && activeTests === null) return null;
	return { activeAgents, activeTests };
}

/** Return true when both samples carry parseable timestamps and incoming is older. */
export function isStaleSampleAt(
	previousRaw: string | undefined,
	incoming: Readonly<Record<string, unknown>>
): boolean {
	if (!previousRaw) return false;
	const prevAt = parseSampleTime(parseComputerSample(previousRaw).at);
	const nextAt = parseSampleTime(incoming.at);
	return prevAt !== null && nextAt !== null && nextAt < prevAt;
}

function parseSampleTime(value: unknown): number | null {
	if (typeof value === 'number' && Number.isFinite(value)) return value;
	if (typeof value === 'string') {
		const parsed = Date.parse(value);
		return Number.isFinite(parsed) ? parsed : null;
	}
	return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
