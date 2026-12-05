import { describe, expect, test } from 'vitest';
import { HubListsMockStore } from '../../src/lib/projects-sessions/HubListsMockStore';
import { HubListsR2Store } from '../../src/lib/projects-sessions/HubListsR2Store';
import { createListsMockFixture } from '../../src/lib/projects-sessions/listsMockFixtures';
import type { HubListsSnapshot } from '$reports/lib/projects-sessions/hub-home/hubLists.types';
import {
	listsStoreFor,
	serveLists,
	sharedListsMockStore,
	type ListsApiDeps
} from '../../src/routes/api/hub-lists/listsApiHandlers';
import { parseListsPostBody } from '../../src/routes/api/hub-lists/listsApiSchema';

const ownerId = 'owner-actor';
const url = 'https://hub.test/api/hub-lists';
const get = () => new Request(url);
const post = (body: unknown) =>
	new Request(url, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: typeof body === 'string' ? body : JSON.stringify(body)
	});
type Sessions = ListsApiDeps['sessions'];
const sessions = (session: unknown) => ({ resolve: async () => session }) as unknown as Sessions;
const ownerSession = { actor: { id: ownerId }, resource: 'projects' };
const newStore = () => new HubListsMockStore({ ownerId, nowIso: '2026-11-30T10:00:00.000Z' });
const owner = (store: ListsApiDeps['store'] = newStore()): ListsApiDeps => ({
	ownerId,
	sessions: sessions(ownerSession),
	store
});
const mark = { action: 'mark-seen', listId: 'groceries' };
const addAs = (agentId: string, agentName: string) => ({
	action: 'agent-add-items',
	listId: 'groceries',
	agentId,
	agentName,
	texts: ['Bread']
});
const send = (deps: ListsApiDeps, body: unknown) => serveLists(post(body), deps);
const json = async <T>(response: Response) => (await response.json()) as T;

function memoryBucket() {
	const objects = new Map<string, string>();
	const bucket = {
		get: async (key: string) => (objects.has(key) ? { text: async () => objects.get(key) } : null),
		put: async (key: string, body: string) => void objects.set(key, body)
	};
	return { objects, bucket: bucket as unknown as Pick<R2Bucket, 'get' | 'put'> };
}

describe('serveLists access and transport', () => {
	test('401 for GET and POST when signed out, with no list data', async () => {
		const deps = { ...owner(), sessions: sessions(null) };
		const read = await serveLists(get(), deps);
		expect(read.status).toBe(401);
		expect(await json(read)).toEqual({ error: 'unauthorized' });
		expect((await send(deps, { action: 'mark-seen', listId: 'groceries' })).status).toBe(401);
	});

	test('403 for a non-owner or non-projects session, leaking no titles or items', async () => {
		const stranger = sessions({ actor: { id: 'someone' }, resource: 'projects' });
		const response = await serveLists(get(), { ...owner(), sessions: stranger });
		const body = await response.text();
		expect(response.status).toBe(403);
		expect(body).toBe('{"error":"forbidden"}');
		expect(body).not.toContain('Groceries');
		const wrong = sessions({ actor: { id: ownerId }, resource: 'x' });
		expect((await serveLists(get(), { ...owner(), sessions: wrong })).status).toBe(403);
	});

	test('sets private, no-store and nosniff headers, and 503 when no store resolves', async () => {
		const response = await serveLists(get(), owner());
		expect(response.headers.get('Cache-Control')).toBe('private, no-store');
		expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
		const unavailable = await serveLists(get(), owner(null));
		expect(unavailable.status).toBe(503);
		expect(await json(unavailable)).toEqual({ error: 'lists-unavailable' });
	});

	test('405 for an unsupported method', async () => {
		const response = await serveLists(new Request(url, { method: 'DELETE' }), owner());
		expect(response.status).toBe(405);
		expect(await json(response)).toEqual({ error: 'method-not-allowed' });
	});
});

describe('serveLists GET and create/revision', () => {
	test('GET returns the mock snapshot with nine lists at revision 0', async () => {
		const snapshot = await json<HubListsSnapshot>(await serveLists(get(), owner()));
		expect(snapshot.mock).toBe(true);
		expect(snapshot.revision).toBe(0);
		expect(snapshot.lists).toHaveLength(9);
	});

	test('create-list with expectedRevision returns the updated snapshot', async () => {
		const response = await send(owner(), {
			action: 'create-list',
			name: 'Holiday gifts',
			area: 'personal',
			showOnHome: true,
			due: null,
			allowedAgentIds: [],
			expectedRevision: 0
		});
		const body = await json<HubListsSnapshot>(response);
		expect(response.status).toBe(200);
		expect(body.revision).toBe(1);
		expect(body.lists.some((list) => list.name === 'Holiday gifts')).toBe(true);
	});

	test('a stale expectedRevision returns 409 revision-conflict', async () => {
		const deps = owner();
		await send(deps, mark);
		const stale = await send(deps, { ...mark, expectedRevision: 0 });
		expect(stale.status).toBe(409);
		expect(await json(stale)).toEqual({ error: 'revision-conflict' });
	});

	test('malformed JSON and schema mismatches return 400 invalid-request', async () => {
		const deps = owner();
		const broken = await send(deps, '{not json');
		expect(broken.status).toBe(400);
		expect(await json(broken)).toEqual({ error: 'invalid-request' });
		const extra = await send(deps, { ...mark, extra: true });
		expect(extra.status).toBe(400);
		const negative = await send(deps, { ...mark, expectedRevision: -1 });
		expect(negative.status).toBe(400);
	});
});

describe('serveLists domain errors and agent receipts', () => {
	test('unknown list and unknown item return 404 not-found', async () => {
		const deps = owner();
		const list = await send(deps, { action: 'delete-list', listId: 'missing-list' });
		expect(list.status).toBe(404);
		expect(await json(list)).toEqual({ error: 'not-found' });
		const item = await send(deps, { action: 'toggle-item', listId: 'groceries', itemId: 'nope' });
		expect(item.status).toBe(404);
	});

	test('unlisted agent returns 403 agent-forbidden; allowed agent receipt can be undone', async () => {
		const deps = owner();
		const denied = await send(deps, addAs('delta', 'Delta'));
		expect(denied.status).toBe(403);
		expect(await json(denied)).toEqual({ error: 'agent-forbidden' });
		const added = await send(deps, addAs('family', 'Family'));
		const receipt = (await json<HubListsSnapshot>(added)).receipts[0];
		const undone = await send(deps, { action: 'undo-agent-receipt', receiptId: receipt?.id ?? '' });
		expect(undone.status).toBe(200);
	});
});

const L = { listId: 'l', itemId: 'i' };
const agent = { agentId: 'a', agentName: 'A' };
const base = { name: 'A', area: 'work', showOnHome: false, due: null, allowedAgentIds: [] };
const samples = [
	{ action: 'create-list', ...base },
	{ action: 'restore-list', list: createListsMockFixture(ownerId).lists[0] },
	{ action: 'restore-item', listId: 'l', item: createListsMockFixture(ownerId).lists[0]?.items[0] },
	{ action: 'update-list', listId: 'l', name: 'B' },
	{ action: 'delete-list', listId: 'l' },
	{ action: 'set-home', listId: 'l', showOnHome: true },
	{ action: 'set-due', listId: 'l', due: null },
	{ action: 'set-agents', listId: 'l', allowedAgentIds: ['family'] },
	{ action: 'mark-seen', listId: 'l' },
	{ action: 'add-items', listId: 'l', texts: ['Milk'] },
	{ action: 'toggle-item', ...L, done: true },
	{ action: 'edit-item', ...L, text: 'Eggs' },
	{ action: 'reorder-item', ...L, toIndex: 0 },
	{ action: 'delete-item', ...L },
	{ action: 'clear-done', listId: 'l' },
	{ action: 'restore-done', listId: 'l', items: [] },
	{ action: 'agent-add-items', listId: 'l', ...agent, texts: ['X'] },
	{ action: 'agent-tick-item', ...L, ...agent },
	{ action: 'agent-create-list', name: 'A', area: 'personal', ...agent },
	{ action: 'undo-agent-receipt', receiptId: 'r' }
];

describe('parseListsPostBody', () => {
	test('accepts all 20 wire actions with and without expectedRevision', () => {
		expect(samples).toHaveLength(20);
		for (const sample of samples) {
			expect(parseListsPostBody(sample).ok).toBe(true);
			const revised = parseListsPostBody({ ...sample, expectedRevision: 3 });
			expect(revised).toMatchObject({ ok: true, expectedRevision: 3 });
		}
	});

	test('rejects an unknown action and extra fields on a strict variant', () => {
		expect(parseListsPostBody({ action: 'drop-table' }).ok).toBe(false);
		expect(parseListsPostBody({ action: 'mark-seen', listId: 'l', extra: 1 }).ok).toBe(false);
	});
});

describe('listsStoreFor production mock guard and live R2', () => {
	test('refuses mock mode in production environments, builds and non-loopback hosts', () => {
		const prod = { HARNESS_PERSONAL_MOCK: '1', NODE_ENV: 'production' };
		expect(listsStoreFor(prod, '127.0.0.1', {})).toBeNull();
		const build = { HARNESS_PERSONAL_MOCK: '1' };
		expect(listsStoreFor(build, '127.0.0.1', { isProductionBuild: true })).toBeNull();
		expect(listsStoreFor(build, 'dafuga-harness.pages.dev', {})).toBeNull();
	});

	test('returns the mock store under test and loopback, never falling back to R2', () => {
		const env = {
			HARNESS_PERSONAL_MOCK: '1',
			NODE_ENV: 'test',
			HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID: ownerId
		};
		expect(listsStoreFor(env, '127.0.0.1', {})).toBeInstanceOf(HubListsMockStore);
		expect(sharedListsMockStore(ownerId)).toBe(sharedListsMockStore(ownerId));
		const refused = { HARNESS_PERSONAL_MOCK: '1', NODE_ENV: 'production' };
		expect(listsStoreFor(refused, '127.0.0.1', { CACHE: memoryBucket().bucket })).toBeNull();
	});

	test('selects R2 in live mode when CACHE is bound, and null when it is not', () => {
		const { bucket } = memoryBucket();
		const live = 'dafuga-harness.pages.dev';
		expect(listsStoreFor({}, live, { CACHE: bucket })).toBeInstanceOf(HubListsR2Store);
		expect(listsStoreFor({}, live, {})).toBeNull();
	});

	test('persists a POST in R2 and reads it back for the owner', async () => {
		const { objects, bucket } = memoryBucket();
		const deps = { ...owner(), store: new HubListsR2Store({ bucket, accounts: null }) };
		const created = await send(deps, {
			action: 'create-list',
			name: 'Live list',
			area: 'work',
			showOnHome: false,
			due: null,
			allowedAgentIds: []
		});
		expect([created.status, objects.size]).toEqual([200, 1]);
		const read = await json<HubListsSnapshot>(await serveLists(get(), deps));
		expect(read.lists.map((list) => list.name)).toContain('Live list');
	});
});
