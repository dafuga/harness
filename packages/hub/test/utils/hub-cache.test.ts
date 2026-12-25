import { expect, test, vi } from 'vitest';
import { hubCache } from '../../src/routes/api/[...path]/hubCache';
import { cacheKey, readCache, writeCache } from 'collaboration';
const identity = {
	principalId: 'google:one',
	projectId: 'a6196e55-8746-4bc5-bfeb-5e2c8771e241',
	repositoryId: 1,
	requestedRef: 'refs/heads/main',
	sourceCommit: 'a'.repeat(40),
	sourceTree: 'b'.repeat(40),
	notesRef: 'refs/notes/harness',
	notesRevision: null,
	evidenceRef: 'refs/heads/harness-evidence',
	evidenceRevision: null,
	historyIndexRevision: null,
	artifactHash: null,
	profile: null
};
test('disposable projection cache isolates principals and notes revisions', async () => {
	const cache = hubCache();
	const bytes = new TextEncoder().encode('project one');
	await writeCache(cache, identity, bytes);
	expect(await readCache(cache, identity)).toEqual(bytes);
	expect(await readCache(cache, { ...identity, principalId: 'google:two' })).toBeNull();
	expect(await readCache(cache, { ...identity, notesRevision: 'c'.repeat(40) })).toBeNull();
});
test('corrupt R2 cache is removed instead of served', async () => {
	const removed: string[] = [];
	const bucket = {
		get: async () => ({
			arrayBuffer: async () => new TextEncoder().encode('broken').buffer,
			customMetadata: {}
		}),
		delete: async (key: string) => {
			removed.push(key);
		}
	} as unknown as R2Bucket;
	const cache = hubCache(bucket);
	expect(await readCache(cache, identity)).toBeNull();
	expect(removed).toHaveLength(1);
});
test('unavailable disposable R2 storage does not prevent rebuilding from GitHub', async () => {
	const fail = async () => {
		throw Error('Unavailable cache');
	};
	const cache = hubCache({ get: fail, put: fail, delete: fail } as unknown as R2Bucket);
	const bytes = new TextEncoder().encode('rebuildable source');
	expect(await readCache(cache, identity)).toBeNull();
	await expect(writeCache(cache, identity, bytes)).resolves.toBeUndefined();
});

import {
	projectionFixture,
	actor,
	project,
	commit,
	cacheEnvelope
} from '../support/projectionFixture';
import { hubSource, hubRead } from '../../src/utils/development-tooling/hubSource';
import { hubBlobProfile } from '../../src/utils/development-tooling/hubRaw';
import { hubHash } from '../../src/utils/development-tooling/hubJson';
test('warm cache cannot hide mismatch between committed bytes and design hash', async () => {
	const f = projectionFixture();
	const path = 'src/pages/example/designs/v001/prompt.md';
	const committed = new TextEncoder().encode('committed A'),
		forged = new TextEncoder().encode('cached B');
	f.files.set(path, committed);
	const context = await hubSource({
		source: f.source,
		cache: f.cache,
		actor,
		project,
		ref: commit
	});
	const entry = context.entries.find((e) => e.path === path)!;
	const hash = await hubHash(forged);
	const identity = {
		...context.identity,
		artifactHash: hash,
		profile: await hubBlobProfile('source', path, entry.sha)
	};
	const key = await cacheKey(identity);
	await f.cache.put(key, cacheEnvelope(identity, forged));
	await expect(hubRead(context, path, hash)).rejects.toThrow();
});

test('fast background polls stay quiet without authorizing stale writes', async () => {
	const { refresh } = await import('../../src/components/projects-sessions/hubHomeReading');
	const state = { fresh: true, updating: false, live: null, home: null } as Parameters<
		typeof refresh
	>[0];
	const reading = { readTurn: 0, reads: { read: async () => {} } } as Parameters<typeof refresh>[1];
	vi.useFakeTimers();
	try {
		const fast = refresh(state, reading);
		expect(state.fresh).toBe(false);
		expect(state.updating).toBe('background');
		await fast;
		vi.advanceTimersByTime(2000);
		expect(state.updating).toBe(false);
		const stale = refresh(state, reading);
		expect(state.updating).toBe(true);
		await stale;
		state.fresh = true;
		const slow = refresh(state, reading);
		vi.advanceTimersByTime(1000);
		expect(state.updating).toBe(true);
		await slow;
		expect(state.updating).toBe(false);
	} finally {
		vi.useRealTimers();
	}
});

test('offline reads keep only the current projection until a refusal or a change of session', async () => {
	const { receiveHome } = await import('../../src/components/projects-sessions/hubHomeReading');
	const { readHome } = await import('../../src/components/projects-sessions/hubHomeClient');
	const { browserApi } = await import('../../src/routes/browserApi');
	const state = {
		account: 'ada',
		page: 'plans',
		cached: null,
		fallback: null,
		home: null,
		fresh: true,
		now: 123
	} as Parameters<typeof receiveHome>[0];
	const apply = (result: NonNullable<typeof state.home>) =>
		receiveHome(state, 'ada', 'plans', result);
	const offline = await readHome(
		browserApi(async () => {
			throw new TypeError('offline');
		}),
		'plans'
	);
	const denied = await readHome(
		browserApi(async () => new Response(null, { status: 403 })),
		'plans'
	);
	expect(offline.transient).toBe(true);
	expect(denied.transient).toBeUndefined();
	apply(offline);
	expect(state.cached).toBeNull();
	const answer = await readHome(
		browserApi(async () =>
			Response.json({
				page: 'plans',
				granted: true,
				actorId: 'ada',
				fields: ['plans'],
				snapshot: { plans: [{ title: 'Review' }], agents: [{ name: 'Unlisted' }] }
			})
		),
		'plans'
	);
	apply(answer);
	const at = state.now;
	apply(offline);
	apply(offline);
	expect(state.fresh).toBe(false);
	expect(state.cached?.at).toBe(at);
	expect(state.cached?.snapshot.plans).toEqual([{ title: 'Review' }]);
	expect(state.cached?.snapshot.agents).toEqual([]);
	apply(denied);
	expect(state.cached).toBeNull();
	expect(state.fallback).toBeNull();
	apply(offline);
	expect(state.cached).toBeNull();
	state.account = 'grace';
	apply(answer);
	expect(state.fallback).toBeNull();
	state.account = 'ada';
	state.page = 'home';
	apply(answer);
	expect(state.fallback).toBeNull();
});

test.each([
	[0, true],
	[429, true],
	[500, true],
	[401, false],
	[403, false],
	[404, false],
	[200, false] // Successful read with granted: false.
] as const)('Home refresh status %i keeps the visible projection: %s', async (status, keep) => {
	const { receiveHome } = await import('../../src/components/projects-sessions/hubHomeReading');
	const { readHome } = await import('../../src/components/projects-sessions/hubHomeClient');
	const { browserApi } = await import('../../src/routes/browserApi');
	const state = {
		account: 'ada',
		page: 'plans',
		now: 123,
		cached: null,
		home: null,
		fallback: null
	} as Parameters<typeof receiveHome>[0];
	const initial = await readHome(
		browserApi(async () =>
			Response.json({
				granted: true,
				page: 'plans',
				actorId: 'ada',
				fields: ['plans'],
				snapshot: { plans: [{ title: 'Review' }] }
			})
		),
		'plans'
	);
	receiveHome(state, 'ada', 'plans', initial);
	expect(state.fallback?.plans).toEqual([{ title: 'Review' }]);
	const refresh = await readHome(
		browserApi(async () => {
			if (status === 0) throw new TypeError('offline');
			return Response.json({ granted: false }, { status });
		}),
		'plans'
	);
	expect(Boolean(refresh.transient)).toBe(keep);
	receiveHome(state, 'ada', 'plans', refresh);
	expect(state.fallback).toBeNull();
	if (keep) expect(state.cached?.snapshot.plans).toEqual([{ title: 'Review' }]);
	else expect(state.cached).toBeNull();
});
