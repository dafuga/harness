import type {
	AgentControlCommand,
	AgentControlReceipt,
	AgentControlResult
} from './agentControlStore.types';

export type { AgentControlCommand, AgentControlReceipt, AgentControlResult };

export function ensureAgentControlSchema(sql: SqlStorage): void {
	sql.exec(`CREATE TABLE IF NOT EXISTS agent_controls(
		actor TEXT NOT NULL, project TEXT NOT NULL, requestId TEXT NOT NULL,
		host TEXT NOT NULL, run NOT NULL, action TEXT NOT NULL, position INTEGER NOT NULL,
		status TEXT NOT NULL, run_key TEXT NOT NULL,
		PRIMARY KEY(actor, project, requestId), UNIQUE(run_key, position));
		CREATE INDEX IF NOT EXISTS agent_pending ON agent_controls(host, position)
		WHERE status='pending';`);
}

const fields = 'actor, project, requestId, host, run, action, position, status';

export function readAgentControl(
	sql: SqlStorage,
	actor: string,
	project: string,
	requestId: string
): AgentControlReceipt | null {
	return (
		sql
			.exec<AgentControlReceipt>(
				`SELECT ${fields} FROM agent_controls WHERE actor=? AND project=? AND requestId=?`,
				actor,
				project,
				requestId
			)
			.toArray()[0] ?? null
	);
}

function valid(command: AgentControlCommand) {
	const { actor, project, requestId, host, run, action, position } = command;
	return (
		[actor, project, requestId, host].every((value) => typeof value === 'string' && value.trim()) &&
		(typeof run === 'string' ? !!run.trim() : Number.isSafeInteger(run) && run > 0) &&
		(action === 'pause' || action === 'resume') &&
		Number.isSafeInteger(position) &&
		position >= 0
	);
}

function matches(receipt: AgentControlReceipt, command: AgentControlCommand) {
	return (
		receipt.host === command.host &&
		receipt.run === command.run &&
		receipt.action === command.action &&
		receipt.position === command.position
	);
}

function loadRun(sql: SqlStorage, host: string, run: string | number) {
	const id = Number(run);
	if (!Number.isSafeInteger(id) || id < 1 || String(id) !== String(run)) return null;
	const key = JSON.stringify([host, id]);
	const row = sql
		.exec<{ payload: string }>('SELECT payload FROM runs WHERE node=? AND id=?', host, key)
		.toArray()[0];
	if (!row) return null;
	const payload = JSON.parse(row.payload);
	if (payload?.node !== host || payload.id !== id) return null;
	return payload;
}

// Native sync omits revision. In that case only a terminal result advances the sequence.
function runState(sql: SqlStorage, key: string, revision: unknown) {
	const latest = sql
		.exec<{
			position: number;
			status: string;
		}>(
			'SELECT position,status FROM agent_controls WHERE run_key=? ORDER BY position DESC LIMIT 1',
			key
		)
		.toArray()[0];
	const next = latest ? latest.position + Number(latest.status !== 'pending') : 0;
	const position = revision === undefined ? next : revision;
	if (typeof position !== 'number' || !Number.isSafeInteger(position) || position < next)
		return null;
	const applied = sql
		.exec<{
			action: string;
		}>(
			"SELECT action FROM agent_controls WHERE run_key=? AND status='applied' ORDER BY position DESC LIMIT 1",
			key
		)
		.toArray()[0];
	const pending = latest?.status === 'pending' && latest.position === position;
	return { key, position, paused: applied?.action === 'pause', pending };
}

function currentRun(sql: SqlStorage, host: string, run: string | number, project: string) {
	const payload = loadRun(sql, host, run);
	if (!payload || payload.project !== project) return null;
	if (payload.state !== 'running' || payload.ended_at != null) return null;
	if (typeof payload.item_id !== 'string' || !payload.item_id.trim()) return null;
	const { item_id: itemId, started_at: startedAt } = payload;
	if (!Number.isSafeInteger(startedAt) || startedAt <= 0) return null;
	const key = JSON.stringify([host, payload.id, itemId, startedAt]);
	const state = runState(sql, key, payload.revision);
	return state && { ...state, itemId, startedAt };
}

export function readAgentControlState(
	sql: SqlStorage,
	host: string,
	run: string | number,
	project: string
) {
	const state = currentRun(sql, host, run, project);
	if (!state) return null;
	const { position, paused, pending } = state;
	return { position, paused, pending };
}

function pendingRun(sql: SqlStorage, receipt: AgentControlReceipt) {
	const state = currentRun(sql, receipt.host, receipt.run, receipt.project);
	return state?.pending && state.position === receipt.position ? state : null;
}

// Serialize across actors. Only one command can own the current revision.
export function reserveAgentControl(
	storage: DurableObjectStorage,
	command: AgentControlCommand
): AgentControlReceipt | null {
	if (!valid(command)) return null;
	return storage.transactionSync(() => {
		const { sql } = storage;
		const { actor, project, requestId, host, run, action, position } = command;
		const prior = readAgentControl(sql, actor, project, requestId);
		if (prior) return matches(prior, command) ? prior : null;
		const state = currentRun(sql, host, run, project);
		if (!state || state.pending || state.position !== position) return null;
		if (action !== (state.paused ? 'resume' : 'pause')) return null;
		const { key } = state;
		sql.exec("UPDATE agent_controls SET status='failed' WHERE run_key=? AND status='pending'", key);
		sql.exec(
			`INSERT INTO agent_controls(${fields},run_key) VALUES(?,?,?,?,?,?,?,'pending',?)`,
			actor,
			project,
			requestId,
			host,
			run,
			action,
			position,
			key
		);
		return readAgentControl(sql, actor, project, requestId);
	});
}

export function pollAgentControls(sql: SqlStorage, host: string) {
	return sql
		.exec<AgentControlReceipt & { run_key: string }>(
			`SELECT ${fields}, run_key FROM agent_controls WHERE host=? AND status='pending' ORDER BY position, rowid`,
			host
		)
		.toArray()
		.flatMap(({ run_key, ...receipt }) => {
			const state = pendingRun(sql, receipt);
			if (!state || state.key !== run_key) return [];
			return [{ ...receipt, itemId: state.itemId, startedAt: state.startedAt }];
		});
}

function validResult(host: string, result: AgentControlResult) {
	if (typeof result.itemId !== 'string' || !result.itemId.trim()) return false;
	if (!Number.isSafeInteger(result.startedAt) || result.startedAt <= 0) return false;
	return valid(result) && host === result.host && ['applied', 'failed'].includes(result.status);
}

// The caller supplies the authenticated node separately from the untrusted result.
export function submitAgentControlResult(
	storage: DurableObjectStorage,
	host: string,
	result: AgentControlResult
): AgentControlReceipt | null {
	if (!validResult(host, result)) return null;
	return storage.transactionSync(() => {
		const { sql } = storage;
		const { actor, project, requestId, status, itemId, startedAt } = result;
		const key = JSON.stringify([host, Number(result.run), itemId, startedAt]);
		const prior = sql
			.exec<AgentControlReceipt>(
				`SELECT ${fields} FROM agent_controls WHERE run_key=? AND position=?`,
				key,
				result.position
			)
			.toArray()[0];
		if (prior?.actor !== actor || prior.project !== project || prior.requestId !== requestId)
			return null;
		if (!matches(prior, result)) return null;
		if (prior.status !== 'pending') return prior.status === status ? prior : null;
		return complete(sql, prior, status);
	});
}

function complete(
	sql: SqlStorage,
	prior: AgentControlReceipt,
	status: AgentControlResult['status']
) {
	const { actor, project, requestId } = prior;
	const key = pendingRun(sql, prior)?.key;
	if (!key) return null;
	const update = sql.exec(
		'UPDATE agent_controls SET status=? WHERE actor=? AND project=? AND requestId=? AND run_key=?',
		status,
		actor,
		project,
		requestId,
		key
	);
	return update.rowsWritten ? { ...prior, status } : null;
}
