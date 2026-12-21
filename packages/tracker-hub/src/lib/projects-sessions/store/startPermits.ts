import { canAcceptComputerWork } from '../protocol/computerModeStore';
import { jobResult, recordJobResult } from './jobFence';
import type { JobInput, StartRequest, StartSample } from './jobFence.types';

function room(resources: StartSample['resources']) {
	if (!resources) return true;
	return (
		(resources.ram?.available_pct ?? 100) >= 10 &&
		resources.ram?.pressure !== 'critical' &&
		(resources.load?.[1] ?? 0) < 1.5 * (resources.cores ?? 1)
	);
}

function active(runner: StartSample['runner']) {
	if (!runner) return true;
	return (
		!runner.held &&
		runner.enabled !== false &&
		runner.automatic_enabled !== false &&
		(runner.capacity?.freeSlots ?? 1) > 0
	);
}

function held(sample: StartSample) {
	return (
		sample.held ||
		sample.offline ||
		sample.start_hold ||
		['offline', 'held', 'overloaded'].includes(sample.status ?? '')
	);
}

function eligible(sample: StartSample, now: number) {
	const age = now - Date.parse(sample.at ?? '');
	return (
		age >= -5000 &&
		age <= 135000 &&
		!held(sample) &&
		active(sample.runner) &&
		room(sample.resources)
	);
}

export function availablePeers(sql: SqlStorage, now: number) {
	return sql
		.exec<{ node: string; sample: string }>(
			`SELECT node,sample FROM start_peers
 WHERE received>=? AND fingerprint NOT IN (SELECT fingerprint FROM revoked_keys) ORDER BY node`,
			now - 135000
		)
		.toArray()
		.filter(
			(row) =>
				eligible(JSON.parse(row.sample) as StartSample, now) &&
				canAcceptComputerWork(sql, row.node).allowed
		)
		.map((row) => row.node);
}

function paused(item: JobInput) {
	return (
		item.deleted ||
		item.adapter_closed ||
		item.schedule_never ||
		item.schedule_off ||
		item.chief_review ||
		(item.needs_daniel && !item.resolved)
	);
}

export function startable(item: JobInput, now: number) {
	if (!['open', 'in_progress'].includes(String(item.status)) || (item.kind ?? 'task') !== 'task')
		return false;
	if (paused(item)) return false;

	if (Date.parse(String(item.parked_until)) > now) return false;
	if (item.launch_source === 'due') return Date.parse(String(item.due)) <= now;
	return item.launch_source === 'automatic' || item.launch_source === 'recovery';
}

function matches(item: JobInput, { peer, token }: StartRequest) {
	return (
		item.auto === token &&
		[item.computer, item.launch_target].every(
			(pin) => pin == null || pin === 'auto' || pin === peer
		)
	);
}

export function alreadyStarted(sql: SqlStorage, id: string, token: string) {
	return (
		sql
			.exec(
				`SELECT 1 FROM start_backfill WHERE cursor < ceiling
 UNION ALL SELECT 1 FROM started_runs WHERE item=? AND token=? LIMIT 1`,
				id,
				token
			)
			.toArray().length > 0
	);
}

/** Due delegation reserves one peer. The scheduler then asks for its automatic slot. */
export function permit(sql: SqlStorage, now: number, generation: number, request: StartRequest) {
	const { id, token, peer } = request;
	const row = sql.exec<{ state: string }>('SELECT state FROM items WHERE id=?', id).toArray()[0];
	if (!row || !availablePeers(sql, now).includes(peer)) return false;
	const item = JSON.parse(row.state) as JobInput;
	if (!matches(item, request) || !startable(item, now) || alreadyStarted(sql, id, token))
		return false;
	return authorize(sql, generation, request, item.launch_source === 'due');
}
function authorize(
	sql: SqlStorage,
	generation: number,
	{ id, token, peer, automatic }: StartRequest,
	due: boolean
) {
	const reservation = JSON.stringify(['due', id, token]);
	const assigned = JSON.stringify([generation, peer]);
	if (!automatic && !due) return false;
	if (!automatic) return recordJobResult(sql, 'starts', reservation, assigned) === undefined;
	if (due && jobResult(sql, 'starts', reservation) !== assigned) return false;
	return recordJobResult(sql, 'starts', JSON.stringify(['start', id, token]), peer) === undefined;
}
