import type { TrackerHubEnv } from '../../../models/projects-sessions/TrackerHub.types';
import { resolveHubAuth } from '../auth/trackerSyncAuth';
import { verifyBearerToken } from '../auth/verifyBearerToken';
import type { HubGateDecision, HubVerification } from './hubGate.types';
import {
	hubErrorResponse,
	rawPathAndQuery,
	readTrackerHubBody,
	trackerHubResponse
} from './hubHttp';

const verifiedHeader = 'x-tracker-hub-verified';
const adminPrefix = '/admin/import';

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
		const headers = new Headers(request.headers);
		headers.delete('authorization');
		headers.set(verifiedHeader, decision.verified);
		return await object().fetch(new Request(request, { headers, body }));
	} catch (error) {
		return hubErrorResponse(request, error);
	}
}

/** Read the Worker's decision inside the object, which only the Worker can reach. */
export function readVerification(request: Request): HubVerification | undefined {
	const value = request.headers.get(verifiedHeader);
	return value === 'node' || value === 'shared' || value === 'admin' ? value : undefined;
}

export function isAdminPath(pathAndQuery: string): boolean {
	return pathAndQuery.startsWith(adminPrefix);
}

async function verifyCaller(
	request: Request,
	env: TrackerHubEnv,
	pathAndQuery: string,
	body: string
): Promise<HubGateDecision> {
	const authorization = request.headers.get('authorization') ?? undefined;
	if (isAdminPath(pathAndQuery)) return verifyAdmin(env, authorization);
	const resolved = resolveHubAuth(env, request.headers.get('x-tracker-node') || '?');
	const signed = { method: request.method, pathAndQuery, body };
	if (!resolved || !(await resolved.auth.verify(signed, authorization))) return unauthorized();
	return { verified: resolved.scoped ? 'node' : 'shared' };
}

async function verifyAdmin(
	env: TrackerHubEnv,
	authorization: string | undefined
): Promise<HubGateDecision> {
	const token = env.TRACKER_HUB_IMPORT_TOKEN?.trim();
	if (!token) return { refused: trackerHubResponse(404, { error: 'not found' }) };
	return (await verifyBearerToken(authorization, token)) ? { verified: 'admin' } : unauthorized();
}

function unauthorized(): HubGateDecision {
	return { refused: trackerHubResponse(401, { error: 'unauthorized' }) };
}
