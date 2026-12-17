import type {
	TrackerHubImportOp,
	TrackerHubMetaEntry,
	TrackerHubStore
} from '../../../models/projects-sessions/TrackerHub.types';
import type { AdminImportContext } from './hubAdminRoutes.types';
import { trackerHubResponse } from './hubHttp';
import { parseBody } from './hubRoutes';
import { TrackerHubInputError } from './TrackerHubInputError';

const encoder = new TextEncoder();

/** Handle one-time admin bundle import routes when TRACKER_HUB_IMPORT_TOKEN is configured. */
export async function handleAdminImport(
	context: AdminImportContext,
	request: Request,
	path: string,
	body: string
): Promise<Response> {
	const rawToken = context.env.TRACKER_HUB_IMPORT_TOKEN;
	const token = typeof rawToken === 'string' ? rawToken.trim() : '';
	if (!token) return trackerHubResponse(404, { error: 'not found' });
	if (!(await verifyBearerToken(request.headers.get('authorization'), token))) {
		return trackerHubResponse(401, { error: 'unauthorized' });
	}
	return routeAdminImport(context.store, request.method, path, body);
}

function routeAdminImport(
	store: TrackerHubStore,
	method: string,
	path: string,
	body: string
): Response {
	if (method === 'GET' && path === '/admin/import/status') {
		return trackerHubResponse(200, store.importStatus());
	}
	if (method === 'POST' && path === '/admin/import/meta') {
		const { rows } = parseBody(body);
		if (!Array.isArray(rows)) throw new TrackerHubInputError(400, 'expected meta rows array');
		const imported = store.importMeta(rows.map(parseMetaRow));
		return trackerHubResponse(200, { ok: true, imported, db_id: store.dbId });
	}
	if (method === 'POST' && path === '/admin/import/ops') {
		const { ops } = parseBody(body);
		if (!Array.isArray(ops)) throw new TrackerHubInputError(400, 'expected ops array');
		const applied = store.importOps(ops.map(parseImportOp));
		return trackerHubResponse(200, { ok: true, applied, db_id: store.dbId, max: store.maxSeq() });
	}
	return trackerHubResponse(404, { error: 'not found' });
}

async function verifyBearerToken(header: string | null, expected: string): Promise<boolean> {
	if (!header || !header.startsWith('Bearer ')) return false;
	const provided = header.slice('Bearer '.length).trim();
	const [actualDigest, expectedDigest] = await Promise.all([
		crypto.subtle.digest('SHA-256', encoder.encode(provided)),
		crypto.subtle.digest('SHA-256', encoder.encode(expected))
	]);
	const a = new Uint8Array(actualDigest);
	const b = new Uint8Array(expectedDigest);
	let diff = 0;
	for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
	return diff === 0;
}

function parseMetaRow(entry: unknown): TrackerHubMetaEntry {
	if (!isRecord(entry) || typeof entry.k !== 'string' || typeof entry.v !== 'string') {
		throw new TrackerHubInputError(400, 'malformed meta row');
	}
	return { k: entry.k, v: entry.v };
}

function parseImportOp(entry: unknown): TrackerHubImportOp {
	if (!isRecord(entry) || !hasValidSeq(entry.seq) || !hasValidOpStrings(entry)) {
		throw new TrackerHubInputError(400, 'malformed import op');
	}
	if (!isRecord(entry.fields)) throw new TrackerHubInputError(400, 'malformed import op fields');
	if (entry.actor != null && typeof entry.actor !== 'string') {
		throw new TrackerHubInputError(400, 'malformed import op actor');
	}
	if (entry.received_at != null && typeof entry.received_at !== 'number') {
		throw new TrackerHubInputError(400, 'malformed import op received_at');
	}
	return entry as unknown as TrackerHubImportOp;
}

function hasValidSeq(value: unknown): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
}

function hasValidOpStrings(entry: Record<string, unknown>): boolean {
	return (
		typeof entry.op_id === 'string' &&
		typeof entry.item_id === 'string' &&
		typeof entry.hlc === 'string' &&
		typeof entry.node === 'string'
	);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
