import type { D1Database } from '@cloudflare/workers-types';
import type { TrackerHubEnv } from '../../../models/projects-sessions/TrackerHub.types';
import {
	TrackerSyncAuth,
	findNodeSecret,
	resolveHubAuth,
	secretFingerprint
} from '../auth/trackerSyncAuth';
import { verifyBearerToken } from '../auth/verifyBearerToken';
import type { HubCaller, HubGateDecision } from './hubGate.types';
import {
	hubErrorResponse,
	rawPathAndQuery,
	readTrackerHubBody,
	trackerHubResponse
} from './hubHttp';
import { parseBody } from './hubRoutes';

const verifiedHeader = 'x-tracker-hub-verified';
const keyHeader = 'x-tracker-hub-key';
const revokeHeader = 'x-tracker-hub-revoke';
const computerModePath = /^\/api\/computers\/([^/]+)\/mode$/;

function isComputerModePath(pathAndQuery: string): boolean {
	const path = pathAndQuery.split('?', 1)[0];
	return path === '/api/computers' || computerModePath.test(path);
}

function isAdminAuthRequest(pathAndQuery: string, authorization: string | undefined): boolean {
	return (
		isAdminPath(pathAndQuery) ||
		(isComputerModePath(pathAndQuery) && Boolean(authorization?.startsWith('Bearer ')))
	);
}

/**
 * Check credentials in the Worker, then forward the request to the hub object.
 * A running object keeps the secrets it started with, so it must never check them itself.
 */
export async function forwardVerified(
	request: Request,
	env: TrackerHubEnv,
	object: () => Pick<DurableObjectStub, 'fetch'>
): Promise<Response> {
	const pathAndQuery = rawPathAndQuery(request.url);
	if (request.method === 'GET' && pathAndQuery === '/health') {
		return trackerHubResponse(200, { ok: true, service: 'tracker-hub' });
	}
	try {
		const body = request.method === 'POST' ? await readTrackerHubBody(request) : undefined;
		const decision = await verifyCaller(request, env, pathAndQuery, body ?? '');
		if ('refused' in decision) return decision.refused;
		const headers = forwardedHeaders(request, decision);
		const response = await object().fetch(new Request(request, { headers, body }));
		const checked = await checkCloudResponse(request, env, response, decision.key);
		if (!checked.ok || pathAndQuery.split('?')[0] !== '/sync/agent-controls/poll') return checked;
		return await signControlPoll(checked, env, decision.key, { request, body });
	} catch (error) {
		return hubErrorResponse(request, error);
	}
}

/** Read the Worker's decision inside the object, which only the Worker can reach. */
export function readCaller(request: Request): HubCaller | undefined {
	const verified = request.headers.get(verifiedHeader);
	const key = request.headers.get(keyHeader);
	if (!key || (verified !== 'node' && verified !== 'shared' && verified !== 'admin')) {
		return undefined;
	}
	return { verified, key, revoke: request.headers.get(revokeHeader) ?? undefined };
}

export function isAdminPath(pathAndQuery: string): boolean {
	return pathAndQuery.startsWith('/admin/');
}

/** Replace anything the caller sent under the Worker's own header names. */
function forwardedHeaders(request: Request, caller: HubCaller): Headers {
	const headers = new Headers(request.headers);
	headers.delete('authorization');
	headers.delete(revokeHeader);
	headers.set(verifiedHeader, caller.verified);
	headers.set(keyHeader, caller.key);
	if (caller.revoke) headers.set(revokeHeader, caller.revoke);
	return headers;
}

async function verifyCaller(
	request: Request,
	env: TrackerHubEnv,
	pathAndQuery: string,
	body: string
): Promise<HubGateDecision> {
	const authorization = request.headers.get('authorization') ?? undefined;
	const adminRequest = isAdminAuthRequest(pathAndQuery, authorization);
	if (adminRequest) {
		const revocation = pathAndQuery === '/admin/revoke' ? body : undefined;
		return verifyAdmin(env, authorization, revocation);
	}
	const peer = request.headers.get('x-tracker-node') || '?';
	const resolved = leased(peer, env) ? await cloudAuth(env) : resolveHubAuth(env, peer);
	const signed = { method: request.method, pathAndQuery, body };
	if (!resolved || !(await resolved.auth.verify(signed, authorization))) return unauthorized();
	const key = await secretFingerprint(resolved.secret);
	return { verified: resolved.scoped ? 'node' : 'shared', key };
}

async function verifyAdmin(
	env: TrackerHubEnv,
	authorization: string | undefined,
	revocation: string | undefined
): Promise<HubGateDecision> {
	const token = env.TRACKER_HUB_IMPORT_TOKEN?.trim();
	if (!token) return { refused: trackerHubResponse(404, { error: 'not found' }) };
	if (!(await verifyBearerToken(authorization, token))) return unauthorized();
	const caller: HubCaller = { verified: 'admin', key: await secretFingerprint(token) };
	if (revocation === undefined) return caller;
	const secret = secretToRevoke(env, token, revocation);
	if (!secret) return { refused: trackerHubResponse(404, { error: 'no key to revoke' }) };
	return { ...caller, revoke: await secretFingerprint(secret) };
}

/** `{"node": "<name>"}` names that node's key; `{"token": true}` names the admin token itself. */
function secretToRevoke(env: TrackerHubEnv, token: string, body: string): string | undefined {
	const { node, token: self } = parseBody(body);
	if (self === true && node === undefined) return token;
	return typeof node === 'string' && self === undefined ? findNodeSecret(env, node) : undefined;
}

function unauthorized(): HubGateDecision {
	return { refused: trackerHubResponse(401, { error: 'unauthorized' }) };
}

/** A cloud grant is usable only while the primary D1 row remains active. */
async function cloudAuth(env: TrackerHubEnv) {
	const db = env.CLOUD_GRANTS as D1Database | undefined;
	const seed = env.CLOUD_GRANT_SEED;
	if (!db || typeof seed !== 'string' || seed.length < 32) return;
	const row = await db
		.prepare(
			`SELECT id FROM cloud_grants WHERE approved_at IS NOT NULL
 AND redeemed_at IS NOT NULL AND revoked_at IS NULL AND denied_at IS NULL AND expires_at>?`
		)
		.bind(Date.now())
		.first<{ id: string }>();
	if (!row) return;
	const encoder = new TextEncoder();
	const key = await crypto.subtle.importKey(
		'raw',
		encoder.encode(seed),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	const mac = await crypto.subtle.sign('HMAC', key, encoder.encode('claude-cloud:' + row.id));
	const secret = Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, '0')).join('');
	return { auth: new TrackerSyncAuth(secret), scoped: true, secret };
}

function leased(peer: string | null, env: TrackerHubEnv) {
	return peer === 'claude-cloud' && Boolean(env.CLOUD_GRANTS || env.CLOUD_GRANT_SEED);
}
async function checkCloudResponse(
	request: Request,
	env: TrackerHubEnv,
	response: Response,
	key: string
) {
	if (!response.ok || !leased(request.headers.get('x-tracker-node'), env)) return response;
	const current = await cloudAuth(env);
	if (current && (await secretFingerprint(current.secret)) === key) return response;
	await response.body?.cancel();
	return trackerHubResponse(401, { error: 'unauthorized' });
}

// Only the gate has current node bindings. Bind the reply to this exact signed poll.
async function signControlPoll(
	response: Response,
	env: TrackerHubEnv,
	key: string,
	{ request, body: poll }: { request: Request; body?: string }
) {
	const peer = request.headers.get('x-tracker-node') ?? '';
	const secret = findNodeSecret(env, peer);
	if (!poll || !secret || (await secretFingerprint(secret)) !== key)
		return trackerHubResponse(401, { error: 'unauthorized' });
	const auth = new TrackerSyncAuth(secret);
	const { commands } = await response.json<{ commands: unknown[] }>();
	const signature = await auth.authorizationHeader({
		method: 'RESPONSE',
		pathAndQuery: rawPathAndQuery(request.url),
		body: JSON.stringify([peer, poll, commands])
	});
	const headers = new Headers(response.headers);
	headers.delete('content-length');
	return new Response(JSON.stringify({ commands, signature }), { headers });
}
