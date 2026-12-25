import { parseBody } from '../protocol/hubRoutes';
import { TrackerHubInputError } from '../protocol/TrackerHubInputError';
import type { ChiefAlertsService } from './ChiefAlertsService';

/** Route HMAC-authenticated Chief of Staff pickup, ack, status, pause/resume, and tick requests. */
export async function routeChiefSync(options: {
	chief: ChiefAlertsService;
	method: string;
	path: string;
	query: URLSearchParams;
	body: string;
	peer: string;
	/** Whether the caller signed with its own key rather than the shared one. */
	ownKey?: boolean;
}): Promise<Response | undefined> {
	const { chief, method, path, query, body, peer, ownKey = false } = options;
	switch (`${method} ${path}`) {
		case 'GET /sync/chief/pickup':
			return handlePickup(chief, query);
		case 'POST /sync/chief/ack':
			return handleAck(chief, body, { peer, ownKey });
		case 'GET /sync/chief/status':
			return jsonResponse(200, chief.status());
		case 'POST /sync/chief/pause':
			chief.pause(peer);
			return jsonResponse(200, chief.status());
		case 'POST /sync/chief/resume':
			return jsonResponse(200, await chief.resume());
		case 'POST /sync/chief/tick':
			return handleTick(chief, body);
		default:
			return undefined;
	}
}

function handlePickup(chief: ChiefAlertsService, query: URLSearchParams): Response {
	const since = nonnegativeInteger(query.get('since'), 0);
	const limit = Math.min(nonnegativeInteger(query.get('limit'), 50), 100);
	const includeAcked = query.get('include_acked') === '1';
	return jsonResponse(200, { ok: true, items: chief.pickup({ since, limit, includeAcked }) });
}

function handleAck(
	chief: ChiefAlertsService,
	body: string,
	by: { peer: string; ownKey: boolean }
): Response {
	const { ids } = parseBody(body);
	if (!Array.isArray(ids) || !ids.every((id): id is string => typeof id === 'string')) {
		throw new TrackerHubInputError(400, 'expected ids string array');
	}
	return jsonResponse(200, { ok: true, acked: chief.ack(ids, by) });
}

async function handleTick(chief: ChiefAlertsService, body: string): Promise<Response> {
	const parsed = body.trim() ? parseBody(body) : {};
	return jsonResponse(200, await chief.tick({ forceDigest: parsed.force_digest === true }));
}

function nonnegativeInteger(raw: string | null, fallback: number): number {
	if (raw === null || raw === '') return fallback;
	const value = Number(raw);
	if (!Number.isSafeInteger(value) || value < 0) {
		throw new TrackerHubInputError(400, 'invalid numeric query parameter');
	}
	return value;
}

function jsonResponse(status: number, payload: unknown): Response {
	const text = JSON.stringify(payload);
	return new Response(text, {
		status,
		headers: {
			'content-type': 'application/json',
			'content-length': String(new TextEncoder().encode(text).byteLength)
		}
	});
}
