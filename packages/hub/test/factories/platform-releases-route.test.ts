import { expect, test } from 'vitest';
import { dispatchHubApiFactory } from '../../src/lib/factories/hubApiFactoryDispatch';
import { createPlatformReleasesStore } from '../../src/routes/api/projects/[project]/apps/platformReleasesStore';
import { servePlatformsServer } from '../../src/routes/api/projects/[project]/platforms/servePlatforms';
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

const makeDeps = (f: ReturnType<typeof overviewFixture>) => ({
	ownerId: OWNER.id,
	sessions: f.homeDeps().sessions,
	releaseStore: createPlatformReleasesStore(f.bucket as unknown as OverviewBucket, OWNER.id),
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
