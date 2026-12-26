import { confirmReceipt } from '@dafuga01/factory-runtime/modules/confirmReceipt';
import type {
	TrackerHubOperation,
	TrackerHubStore
} from '../../../models/projects-sessions/TrackerHub.types';
import { trackerHubResponse } from './hubHttp';
import { TrackerHubInputError } from './TrackerHubInputError';
import type { TrackerHubPolls } from './TrackerHubPolls';

const confirmPush = confirmReceipt({ outcomes: ['recorded'] });
function journalReceipt(value: unknown) {
	if (!isRecord(value)) return;
	const { applied, db_id, last } = value;
	if (typeof db_id !== 'string' || !db_id) return;
	if (typeof applied !== 'number' || !Number.isSafeInteger(applied) || applied < 0) return;
	if (typeof last !== 'number' || !Number.isSafeInteger(last) || last < applied) return;
	return { applied, db_id, last };
}

export function receiveJournalPush(
	store: Pick<TrackerHubStore, 'applyOps' | 'dbId' | 'maxSeq'>,
	body: string,
	scopedNode?: string
): Response {
	const { node, ops } = parseBody(body);
	if (!Array.isArray(ops)) throw new TrackerHubInputError(400, 'invalid operations');
	const operations = ops.map(parseOperation);
	if (
		scopedNode &&
		(node !== scopedNode || operations.some((op) => !belongsToNode(op, scopedNode)))
	) {
		return trackerHubResponse(403, { error: 'operation belongs to another node' });
	}
	const db_id = store.dbId;
	const applied = store.applyOps(operations);
	const result = confirmPush(
		{ applied, db_id: store.dbId, last: store.maxSeq() },
		{
			parse: journalReceipt,
			match: (row) =>
				row.db_id === db_id && row.applied <= operations.length ? 'recorded' : undefined
		}
	);
	return result.confirmed
		? trackerHubResponse(200, { ok: true, ...result.receipt })
		: trackerHubResponse(503, { error: 'unconfirmed journal push' });
}

export async function readJournalPage(
	store: TrackerHubStore,
	polls: TrackerHubPolls,
	query: URLSearchParams,
	signal: AbortSignal | undefined
): Promise<Response> {
	const since = nonnegativeInteger(query, 'since', 0);
	const limit = Math.min(nonnegativeInteger(query, 'limit', 1000), 5000);
	const wait = Math.min(nonnegativeNumber(query, 'wait', 0), 60) * 1000;
	let ops = store.opsSince(since, limit);
	if (ops.length === 0 && wait > 0 && store.maxSeq() >= since) {
		await polls.wait(wait, signal);
		signal?.throwIfAborted();
		ops = store.opsSince(since, limit);
	}
	const max = store.maxSeq();
	return trackerHubResponse(200, {
		ops,
		last: ops.at(-1)?.seq ?? Math.min(since, max),
		max,
		db_id: store.dbId,
		hub: store.node
	});
}

export function grantDuePermission(body: string, automatic: boolean): Response {
	if (!automatic) parseBody(body);
	return trackerHubResponse(200, { allowed: false });
}

export function recordFleetTelemetry(store: TrackerHubStore, body: string, peer: string): Response {
	return recordMachineReport(store, parseBody(body), peer);
}

export function recordMachineReport(
	store: TrackerHubStore,
	{ sample, runs }: Record<string, unknown>,
	peer: string
): Response {
	if (sample !== undefined && sample !== null) {
		if (!isRecord(sample)) throw new TrackerHubInputError(400, 'malformed machine sample');
		store.recordMachine({ ...sample, node: peer });
	}
	if (Array.isArray(runs)) store.importRuns(peer, runs);
	return trackerHubResponse(200, {
		ok: true,
		machines: store.latestMachines(),
		run_history: store.runHistoryFor(peer)
	});
}

export function parseBody(body: string): Record<string, unknown> {
	let parsed: unknown;
	try {
		parsed = JSON.parse(body);
	} catch {
		throw new TrackerHubInputError(400, 'invalid JSON body');
	}
	if (!isRecord(parsed)) throw new TrackerHubInputError(400, 'expected a JSON object');
	return parsed;
}

function belongsToNode({ node, op_id, hlc }: TrackerHubOperation, scopedNode: string): boolean {
	return (
		node === scopedNode && op_id === hlc && /^\d{15}-\d{6}-(.+)$/.exec(hlc)?.[1] === scopedNode
	);
}

function parseOperation(operation: unknown): TrackerHubOperation {
	if (
		!isRecord(operation) ||
		typeof operation.op_id !== 'string' ||
		typeof operation.item_id !== 'string' ||
		typeof operation.hlc !== 'string' ||
		typeof operation.node !== 'string'
	) {
		throw new TrackerHubInputError(400, 'malformed op');
	}
	if (!isRecord(operation.fields)) throw new TrackerHubInputError(400, 'malformed op fields');
	if (operation.actor != null && typeof operation.actor !== 'string') {
		throw new TrackerHubInputError(400, 'malformed op actor');
	}
	return operation as unknown as TrackerHubOperation;
}

function nonnegativeNumber(query: URLSearchParams, key: string, fallback: number): number {
	const parameter = query.get(key);
	const value = parameter === null || parameter === '' ? fallback : Number(parameter);
	if (!Number.isFinite(value) || value < 0) throw new TrackerHubInputError(400, `invalid ${key}`);
	return value;
}

function nonnegativeInteger(query: URLSearchParams, key: string, fallback: number): number {
	const value = nonnegativeNumber(query, key, fallback);
	if (!Number.isSafeInteger(value)) throw new TrackerHubInputError(400, `invalid ${key}`);
	return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
