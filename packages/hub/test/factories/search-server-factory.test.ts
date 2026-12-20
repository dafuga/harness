import { expect, test, vi } from 'vitest';
import {
	createMemorySearchIndexStore,
	querySearchIndex,
	sanitizeIndexEntry,
	serveSearch,
	updateSearchIndex
} from '../../src/lib/factories/SearchServerFactory';
import type { SearchCallerSession } from '../../src/lib/factories/SearchServerFactory.types';

const OWNER: SearchCallerSession = { actor: { id: 'owner-1' }, kind: 'browser' };
const OTHER: SearchCallerSession = { actor: { id: 'other-2' }, kind: 'browser' };
const NATIVE_PROJECTS: SearchCallerSession = {
	actor: { id: 'owner-1' },
	kind: 'native',
	resource: 'projects'
};
const NATIVE_WRONG_RESOURCE: SearchCallerSession = {
	actor: { id: 'owner-1' },
	kind: 'native',
	resource: 'vault'
};

function makeSessions(session: SearchCallerSession | null) {
	return { resolve: vi.fn().mockResolvedValue(session) };
}

function makeRequest(path = '/api/search?q=deploy', method = 'GET') {
	return new Request(`https://hub.example.test${path}`, { method });
}

test('denies anonymous, other-account, wrong-resource, and non-GET callers before reading the index', async () => {
	const store = createMemorySearchIndexStore();
	const readSpy = vi.spyOn(store, 'read');

	for (const session of [null, OTHER, NATIVE_WRONG_RESOURCE]) {
		const res = await serveSearch(makeRequest(), {
			ownerId: OWNER.actor.id,
			sessions: makeSessions(session),
			index: store,
			now: 1000
		});
		expect(res.status).toBe(404);
		expect(res.headers.get('cache-control')).toContain('no-store');
		expect(res.headers.get('x-content-type-options')).toBe('nosniff');
	}
	const postRes = await serveSearch(makeRequest('/api/search?q=deploy', 'POST'), {
		ownerId: OWNER.actor.id,
		sessions: makeSessions(OWNER),
		index: store,
		now: 1000
	});
	expect(postRes.status).toBe(404);
	expect(readSpy).not.toHaveBeenCalled();
});

test('indexes Vault entries by name only and strips secrets, URLs, notes, and snippets', async () => {
	const store = createMemorySearchIndexStore();
	const snapshot = await updateSearchIndex(
		store,
		[
			{
				op: 'upsert',
				kind: 'vault',
				id: 'v-1',
				entry: {
					name: 'Production Deploy Token',
					project: 'harness',
					ownerId: OWNER.actor.id,
					secret: 's3cr3t-value',
					password: 'pw-value',
					token: 'tok-value',
					url: 'https://secret.example.test?key=123',
					notes: 'private note',
					snippet: 'private snippet',
					subtitle: 'private subtitle'
				}
			}
		],
		{ now: 2000 }
	);
	expect(snapshot.version).toBe(1);
	expect(snapshot.entries).toHaveLength(1);
	expect(JSON.stringify(snapshot.entries[0])).not.toMatch(
		/s3cr3t|pw-value|tok-value|private|secret\.example/
	);
	expect(snapshot.entries[0].title).toBe('Production Deploy Token');

	const missingName = sanitizeIndexEntry(
		{ op: 'upsert', kind: 'vault', id: 'v-empty', entry: { secret: 'only-secret' } },
		'2026-12-20T00:00:00Z'
	);
	expect(missingName).toBeNull();
});

test('omits inaccessible results silently without leaking titles, ids, or counts', async () => {
	const store = createMemorySearchIndexStore();
	await updateSearchIndex(store, [
		{
			op: 'upsert',
			kind: 'tasks',
			id: 't-open',
			entry: { title: 'Deploy Hub', project: 'harness', ownerId: OWNER.actor.id }
		},
		{
			op: 'upsert',
			kind: 'tasks',
			id: 't-hidden',
			entry: { title: 'Deploy Secret Plan', project: 'other', ownerId: 'someone-else' }
		}
	]);
	const res = await serveSearch(makeRequest('/api/search?q=deploy'), {
		ownerId: OWNER.actor.id,
		sessions: makeSessions(NATIVE_PROJECTS),
		index: store,
		now: 3000
	});
	expect(res.status).toBe(200);
	const body = await res.json();
	expect(body.totalCount).toBe(1);
	expect(body.results.map((item: { id: string }) => item.id)).toEqual(['t-open']);
	expect(JSON.stringify(body)).not.toContain('t-hidden');
	expect(JSON.stringify(body)).not.toContain('Deploy Secret Plan');
});

test('answers from current index and schedules catch-up when behind, and rejects invalid kind', async () => {
	const store = createMemorySearchIndexStore();
	await updateSearchIndex(
		store,
		[
			{
				op: 'upsert',
				kind: 'settings',
				id: 's-1',
				entry: { title: 'Quiet hours', ownerId: OWNER.actor.id }
			},
			{
				op: 'upsert',
				kind: 'plans',
				id: 'p-1',
				entry: { title: 'Remove me', ownerId: OWNER.actor.id }
			},
			{ op: 'delete', kind: 'plans', id: 'p-1' }
		],
		{ version: 2 }
	);
	const scheduleCatchUp = vi.fn();
	const result = await querySearchIndex(
		{ text: 'quiet', caller: OWNER },
		{
			ownerId: OWNER.actor.id,
			index: store,
			now: 4000,
			latestSourceVersion: 5,
			scheduleCatchUp
		}
	);
	expect(result.indexBehind).toBe(true);
	expect(result.catchUpScheduled).toBe(true);
	expect(scheduleCatchUp).toHaveBeenCalledWith(2, 5);
	expect(result.results.map((r) => r.id)).toEqual(['s-1']);

	const badKind = await serveSearch(makeRequest('/api/search?q=quiet&kind=bogus'), {
		ownerId: OWNER.actor.id,
		sessions: makeSessions(OWNER),
		index: store,
		now: 4000
	});
	expect(badKind.status).toBe(400);
});
