import { expect, test } from 'vitest';
import { dispatchHubApiFactory } from '../../src/lib/factories/hubApiFactoryDispatch';
import { createPlatformReleasesStore } from '../../src/lib/factories/PlatformsServerFactory.releaseStore';
import { servePlatformsServer } from '../../src/lib/factories/PlatformsServerFactory.serve';
import * as releaseRoute from '../../src/routes/api/projects/[project]/platforms/[platform]/release/+server';
import type { OverviewBucket } from '../../src/routes/api/tracker-overview/trackerOverviewCache.types';
import { OTHER, OWNER, overviewFixture } from '../support/trackerOverviewFixture';
import { ORIGIN } from '../support/authFixture';

const body = {
	version: '1.0.3',
	build: 'Build 431, TestFlight',
	recordedAt: '2026-12-20T18:00:00.000Z',
	status: 'Live',
	idempotencyKey: 'ios-post-0001'
};

const makePost = (platform: string, payload: unknown, headers: Record<string, string> = {}) =>
	new Request(`${ORIGIN}/api/projects/harness/platforms/${platform}/release`, {
		method: 'POST',
		headers: { 'content-type': 'application/json', ...headers },
		body: JSON.stringify(payload)
	});

/** R2's conditional writes: a write on a stale version is not made. */
function conditional(f: ReturnType<typeof overviewFixture>): OverviewBucket {
	const bucket = f.bucket as unknown as OverviewBucket;
	const versions = new Map<string, number>();
	return {
		delete: (key: string) => bucket.delete(key),
		get: async (key: string) => {
			const stored = await bucket.get(key);
			return stored && { text: () => stored.text(), etag: String(versions.get(key) ?? 0) };
		},
		put: async (key: string, body: string, options?: R2PutOptions) => {
			const onlyIf = options?.onlyIf as R2Conditional | undefined;
			const exists = Boolean(await bucket.get(key));
			const version = String(versions.get(key) ?? 0);
			if (onlyIf?.etagDoesNotMatch === '*' && exists) return null;
			if (onlyIf?.etagMatches && onlyIf.etagMatches !== version) return null;
			versions.set(key, Number(version) + 1);
			await bucket.put(key, body);
			return { etag: String(Number(version) + 1) };
		}
	} as unknown as OverviewBucket;
}

const makeDeps = (f: ReturnType<typeof overviewFixture>) => ({
	ownerId: OWNER.id,
	sessions: f.homeDeps().sessions,
	releaseStore: createPlatformReleasesStore(conditional(f), OWNER.id),
	resolveProject: async (projectId: string) =>
		projectId === 'harness'
			? {
					source: 'deployed-hub' as const,
					projectId: 'harness',
					ownerId: OWNER.id,
					name: 'Harness',
					revision: 'a'.repeat(40),
					allowedHosts: ['hub.example'],
					appProject: null
				}
			: null
});

test('POST release route masks callers, rejects bad methods/origins/payloads, and keeps no-store', async () => {
	expect(Object.keys(releaseRoute)).toEqual(['POST']);
	const f = overviewFixture();
	const deps = makeDeps(f);
	const ownerAuth = { authorization: `Bearer ${await f.native(OWNER)}` };
	const otherAuth = { authorization: `Bearer ${await f.native(OTHER)}` };
	const call = (req: Request, platform = 'ios') =>
		servePlatformsServer(req, 'release', deps, { project: 'harness', platform });

	const unauth = await call(makePost('ios', body));
	expect(unauth.status).toBe(404);
	expect(unauth.headers.get('cache-control')).toBe('private, no-store');
	expect((await call(makePost('ios', body, otherAuth))).status).toBe(404);
	const badMethod = new Request(`${ORIGIN}/api/projects/harness/platforms/ios/release`, {
		method: 'GET',
		headers: ownerAuth
	});
	expect((await call(badMethod)).status).toBe(405);
	expect(
		(await call(makePost('ios', body, { ...ownerAuth, origin: 'https://evil.example' }))).status
	).toBe(403);
	expect((await call(makePost('ios', { ...body, ownerId: OWNER.id }, ownerAuth))).status).toBe(400);
	expect((await call(makePost('windows', body, ownerAuth), 'windows')).status).toBe(404);
	const dispatchRes = await dispatchHubApiFactory(
		'PlatformsServerFactory',
		{ request: makePost('ios', body), params: { project: 'harness', platform: 'ios' } },
		'platforms-release'
	);
	expect(dispatchRes.status).toBe(404);
});

test('POST release persists idempotently and feeds GET /api/projects/harness/platforms', async () => {
	const f = overviewFixture();
	const deps = makeDeps(f);
	const ownerAuth = { authorization: `Bearer ${await f.native(OWNER)}` };
	const call = (payload: unknown) =>
		servePlatformsServer(makePost('ios', payload, ownerAuth), 'release', deps, {
			project: 'harness',
			platform: 'ios'
		});
	const created = await call(body);
	expect(created.status).toBe(201);
	expect(created.headers.get('cache-control')).toBe('private, no-store');
	expect(await created.json()).toEqual({
		projectId: 'harness',
		release: {
			platform: 'ios',
			version: '1.0.3',
			build: 'Build 431, TestFlight',
			recordedAt: '2026-12-20T18:00:00.000Z',
			status: 'Live'
		},
		applied: true,
		replayed: false
	});
	const replayed = await call(body);
	expect(replayed.status).toBe(200);
	expect(await replayed.json()).toMatchObject({ applied: false, replayed: true });
	const listed = await servePlatformsServer(
		new Request(`${ORIGIN}/api/projects/harness/platforms`, { headers: ownerAuth }),
		'list',
		deps,
		{ project: 'harness' }
	);
	const listBody = (await listed.json()) as {
		platforms: Array<{ id: string; version: string | null; build: string | null; status: string }>;
	};
	expect(listBody.platforms.find((p) => p.id === 'ios')).toMatchObject({
		version: '1.0.3',
		build: 'Build 431, TestFlight',
		status: 'Live'
	});
	expect(JSON.stringify(listBody)).not.toContain(OWNER.id);
});

test('POST release refuses a reused key, keeps the newer report and never crosses owners', async () => {
	const f = overviewFixture();
	const deps = makeDeps(f);
	const ownerAuth = { authorization: `Bearer ${await f.native(OWNER)}` };
	const call = async (payload: unknown) => {
		const response = await servePlatformsServer(
			makePost('ios', payload, ownerAuth),
			'release',
			deps,
			{ project: 'harness', platform: 'ios' }
		);
		return { status: response.status, body: await response.json() };
	};
	expect((await call(body)).status).toBe(201);
	const later = { ...body, version: '1.0.4', recordedAt: '2026-12-20T19:00:00.000Z' };
	expect(await call(later)).toEqual({ status: 409, body: { error: 'idempotency-conflict' } });
	const unkeyed = { ...body, idempotencyKey: undefined };
	expect(await call(unkeyed)).toMatchObject({
		status: 200,
		body: { applied: false, replayed: true }
	});
	const older = { ...unkeyed, version: '0.9.0', recordedAt: '2026-12-19T12:00:00.000Z' };
	expect(await call(older)).toMatchObject({
		status: 200,
		body: { applied: false, replayed: false, release: { version: '1.0.3' } }
	});
	expect(await call({ ...later, idempotencyKey: 'ios-post-0002' })).toMatchObject({
		status: 201,
		body: { applied: true, release: { version: '1.0.4' } }
	});

	const bucket = f.bucket as unknown as OverviewBucket;
	expect(await createPlatformReleasesStore(bucket, OTHER.id).listReleases('harness')).toEqual([]);
	expect(await deps.releaseStore.listReleases('other-project')).toEqual([]);
});

test('a stored release naming another owner is not read', async () => {
	const f = overviewFixture();
	const bucket = f.bucket as unknown as OverviewBucket;
	let key = '';
	const capture = {
		get: (name: string) => bucket.get(name),
		put: (...args: Parameters<OverviewBucket['put']>) => {
			key = args[0];
			return bucket.put(...args);
		}
	} as unknown as OverviewBucket;
	const store = createPlatformReleasesStore(bucket, OWNER.id);
	const writer = createPlatformReleasesStore(capture, OWNER.id);
	const record = writer.draftRelease({ projectId: 'harness', platform: 'ios', release: body });
	await writer.putRelease(record, null);
	expect(await store.getRelease('harness', 'ios')).not.toBeNull();
	await bucket.put(key, JSON.stringify({ ...record, ownerId: OTHER.id }));
	expect(await store.getRelease('harness', 'ios')).toBeNull();
});

test('two reports at the same moment do not overwrite each other', async () => {
	const f = overviewFixture();
	const deps = makeDeps(f);
	const ownerAuth = { authorization: `Bearer ${await f.native(OWNER)}` };
	const send = (version: string, recordedAt: string) =>
		servePlatformsServer(
			makePost('ios', { version, recordedAt, status: 'Live' }, ownerAuth),
			'release',
			deps,
			{ project: 'harness', platform: 'ios' }
		);
	await Promise.all([
		send('2.0.0', '2026-12-21T10:00:00.000Z'),
		send('1.9.0', '2026-12-21T09:00:00.000Z')
	]);
	expect((await deps.releaseStore.getRelease('harness', 'ios'))?.version).toBe('2.0.0');
});
