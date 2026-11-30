// @harness-uid u_hl03apihandlers
import { HubListsMockStore } from '../../../lib/projects-sessions/HubListsMockStore';
import { HubListsR2Store } from '../../../lib/projects-sessions/HubListsR2Store';
import { HubListsStoreError } from '../../../lib/projects-sessions/HubListsStoreError';
import type { HubListsStorePort } from '../../../lib/projects-sessions/hubListsStore.types';
import {
	PersonalMockProductionError,
	resolvePersonalMockMode
} from '../../../../../../src/utils/projects-sessions/personalMockGuard';
import { hubHttpFailure } from '../[...path]/hub-api-controller/hubHttp';
import { readOverviewText } from '../tracker-overview/trackerOverviewBody';
import { parseListsPostBody } from './listsApiSchema';
import type { ListsApiDeps, ListsStoreEnvConfig } from './listsApiHandlers.types';

export type { ListsApiDeps, ListsStoreEnvConfig };

const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const error = (status: number, code: string) => Response.json({ error: code }, { status, headers });
const MAX_BODY_BYTES = 256 * 1024;

const sharedByOwner = new Map<string, HubListsMockStore>();

/** One in-memory lists store per owner and process. Only mock mode ever reaches it. */
export function sharedListsMockStore(ownerId: string): HubListsMockStore {
	let store = sharedByOwner.get(ownerId);
	if (!store) {
		store = new HubListsMockStore({ ownerId, onLog: (line) => console.info(line) });
		sharedByOwner.set(ownerId, store);
	}
	return store;
}

/**
 * Picks the lists store for one request. HARNESS_PERSONAL_MOCK=1 selects the shared mock store
 * unless production is detected, in which case it returns null. Otherwise a bound R2 bucket
 * serves live lists, and an unbound one returns null.
 */
export function listsStoreFor(
	privateEnv: Record<string, unknown>,
	host: string,
	config: ListsStoreEnvConfig
): HubListsStorePort | null {
	const env = Object.fromEntries(
		Object.entries(privateEnv).filter(
			(entry): entry is [string, string] => typeof entry[1] === 'string'
		)
	);
	let mock: boolean;
	try {
		const state = resolvePersonalMockMode(env, {
			host,
			isProductionBuild: config.isProductionBuild
		});
		mock = state.enabled;
	} catch (cause) {
		if (cause instanceof PersonalMockProductionError) return null;
		throw cause;
	}
	if (mock) return sharedListsMockStore(env.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID ?? 'owner');
	if (!config.CACHE) return null;
	return new HubListsR2Store({ bucket: config.CACHE, accounts: config.ACCOUNT_SYNC ?? null });
}

/** Owner-only Hub Lists API. Signed out gets 401; any other actor, or a non-projects session, 403. */
export async function serveLists(request: Request, deps: ListsApiDeps): Promise<Response> {
	const session = await deps.sessions?.resolve(request);
	if (!session) return error(401, 'unauthorized');
	if (!deps.ownerId || session.actor.id !== deps.ownerId || session.resource !== 'projects') {
		return error(403, 'forbidden');
	}
	const store = deps.store;
	if (!store) return error(503, 'lists-unavailable');
	const ownerId = deps.ownerId;
	if (request.method === 'GET') {
		return Response.json(await store.read(ownerId), { headers });
	}
	if (request.method !== 'POST') return error(405, 'method-not-allowed');
	return runPost(request, store, ownerId);
}

async function runPost(
	request: Request,
	store: HubListsStorePort,
	ownerId: string
): Promise<Response> {
	const body = await boundedJson(request);
	if (body instanceof Response) return body;
	const parsed = parseListsPostBody(body);
	if (!parsed.ok) return error(400, 'invalid-request');
	try {
		const snapshot = await store.mutate(ownerId, parsed.action, parsed.expectedRevision);
		return Response.json(snapshot, { headers });
	} catch (cause) {
		return storeFailure(cause);
	}
}

/** Parsed JSON, or a Response when the body is unreadable, oversized or not JSON. */
async function boundedJson(request: Request): Promise<unknown> {
	try {
		const text = await readOverviewText(request, MAX_BODY_BYTES);
		return JSON.parse(text) as unknown;
	} catch (cause) {
		if (cause instanceof SyntaxError) return error(400, 'invalid-request');
		return hubHttpFailure(cause);
	}
}

/** Maps a store error kind to its HTTP status. Any other failure is a server fault. */
function storeFailure(cause: unknown): Response {
	if (!(cause instanceof HubListsStoreError)) throw cause;
	switch (cause.kind) {
		case 'not-found':
			return error(404, 'not-found');
		case 'revision-conflict':
			return error(409, 'revision-conflict');
		case 'agent-forbidden':
			return error(403, 'agent-forbidden');
		case 'invalid-input':
			return error(400, 'invalid-request');
		case 'storage-unavailable':
			return error(503, 'lists-unavailable');
	}
}
