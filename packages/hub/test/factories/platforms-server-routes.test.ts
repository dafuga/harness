import { expect, test } from 'vitest';
import { dispatchHubApiFactory } from '../../src/lib/factories/hubApiFactoryDispatch';
import type { SessionRecord } from '../../src/models/accounts-access/HubAuthStore.types';
import { resolveOwnerProject } from '../../src/routes/api/projects/[project]/ownerProjectScope';
import type {
	OwnerProjectBucket,
	TrustedOwnerProject
} from '../../src/routes/api/projects/[project]/ownerProjectScope.types';
import { servePlatformsServer } from '../../src/lib/factories/PlatformsServerFactory.serve';
import * as listRoute from '../../src/routes/api/projects/[project]/platforms/+server';
import * as detailRoute from '../../src/routes/api/projects/[project]/platforms/[platform]/+server';

const ORIGIN = 'https://hub.example';
const STAMP = `0.1.5-${'a'.repeat(40)}.1700000000000`;

const makeSession = (id: string, kind: 'browser' | 'native' = 'browser', resource = 'projects') =>
	({
		id: 'sess-1',
		actor: { id, email: `${id}@example.com`, name: id },
		kind,
		resource,
		createdAt: Date.now() - 1000,
		expiresAt: Date.now() + 60_000,
		revokedAt: null
	}) as unknown as SessionRecord;

const sessionsFor = (session: SessionRecord | null) => ({ resolve: async () => session });
const trustedHarness: TrustedOwnerProject = {
	source: 'deployed-hub',
	projectId: 'harness',
	ownerId: 'owner-1',
	name: 'Harness',
	revision: STAMP,
	allowedHosts: ['hub.example'],
	appProject: null
};
const emptyBucket = {
	get: async () => null,
	put: async () => ({ etag: 'e1' }),
	list: async () => ({ objects: [], truncated: false })
} as unknown as OwnerProjectBucket;
const getPlatforms = (
	deps: Parameters<typeof servePlatformsServer>[2],
	project = 'harness',
	query = ''
) => {
	const url = `${ORIGIN}/api/projects/${project}/platforms${query}`;
	return servePlatformsServer(new Request(url), 'list', deps, { project });
};
const getDetail = (
	deps: Parameters<typeof servePlatformsServer>[2],
	project: string,
	platform: string
) => {
	const url = `${ORIGIN}/api/projects/${project}/platforms/${platform}`;
	return servePlatformsServer(new Request(url), 'detail', deps, { project, platform });
};

test('platform route modules export GET only and dispatch rejects unknown ops', async () => {
	expect(Object.keys(listRoute)).toEqual(['GET']);
	expect(Object.keys(detailRoute)).toEqual(['GET']);
	const badOp = await dispatchHubApiFactory(
		'PlatformsServerFactory',
		{ request: new Request(`${ORIGIN}/api/projects/harness/platforms`) },
		'apps-release'
	);
	expect(badOp.status).toBe(404);
});

test('masks unauthenticated, wrong-resource, non-owner and missing-owner callers as 404 private no-store', async () => {
	const resolveProject = async (id: string) => (id === 'harness' ? trustedHarness : null);
	for (const deps of [
		{ ownerId: 'owner-1', sessions: sessionsFor(null), resolveProject },
		{
			ownerId: 'owner-1',
			sessions: sessionsFor(makeSession('owner-1', 'native', 'other')),
			resolveProject
		},
		{ ownerId: 'owner-1', sessions: sessionsFor(makeSession('intruder')), resolveProject },
		{ ownerId: '', sessions: sessionsFor(makeSession('owner-1')), resolveProject }
	]) {
		const res = await getPlatforms(deps);
		expect(res.status).toBe(404);
		expect(res.headers.get('cache-control')).toBe('private, no-store');
		expect(res.headers.get('x-content-type-options')).toBe('nosniff');
	}
});

const ownerDeps = () => ({
	ownerId: 'owner-1',
	sessions: sessionsFor(makeSession('owner-1', 'native', 'projects')),
	resolveProject: (id: string) =>
		resolveOwnerProject(id, {
			bucket: emptyBucket,
			ownerId: 'owner-1',
			config: { HARNESS_PUBLIC_ORIGIN: ORIGIN, HARNESS_ENVIRONMENT: 'production' },
			hubVersion: STAMP,
			now: 1700000000000
		})
});

test('serves harness platforms with real release data and no private leakage', async () => {
	const listRes = await getPlatforms(ownerDeps());
	expect(listRes.status).toBe(200);
	expect(listRes.headers.get('cache-control')).toBe('private, no-store');
	const body = (await listRes.json()) as {
		projectId: string;
		revision: string;
		platforms: Array<{ id: string; adapters: unknown[] }>;
	};
	expect(body.projectId).toBe('harness');
	expect(body.revision).toBe(STAMP);
	expect(body.platforms.map((p) => p.id)).toEqual([
		'ios',
		'macos',
		'web',
		'worker',
		'cli',
		'android'
	]);
	expect(body.platforms.flatMap((p) => p.adapters)).toHaveLength(16);
	expect(body.platforms.find((p) => p.id === 'web')).toMatchObject({
		version: STAMP,
		build: 'a'.repeat(40),
		recordedAt: new Date(1700000000000).toISOString()
	});
	const serialized = JSON.stringify(body);
	expect(serialized).not.toContain('owner-1');
	expect(serialized).not.toContain('allowedHosts');
});

test('serves scoped platform detail and rejects writes, bad commits and unknown targets', async () => {
	const deps = ownerDeps();
	const detailRes = await getDetail(deps, 'harness', 'ios');
	expect(detailRes.status).toBe(200);
	const detail = (await detailRes.json()) as {
		platform: { id: string; adapters: Array<{ id: string }> };
	};
	expect(detail.platform.id).toBe('ios');
	expect(detail.platform.adapters.map((a) => a.id)).toEqual([
		'CapacitorEnvironmentAdapter',
		'HarnessVaultPlugin',
		'HarnessRemotePlugin',
		'HarnessAccountPlugin'
	]);
	expect((await getDetail(deps, 'harness', 'windows')).status).toBe(404);
	const writeAttempt = await servePlatformsServer(
		new Request(`${ORIGIN}/api/projects/harness/platforms`, { method: 'POST' }),
		'list',
		deps,
		{ project: 'harness' }
	);
	expect(writeAttempt.status).toBe(405);
	expect((await getPlatforms(deps, 'harness', '?commit=a&commit=b')).status).toBe(400);
	const mismatch = await getPlatforms(deps, 'harness', '?commit=wrong');
	expect(mismatch.status).toBe(409);
	expect(await mismatch.json()).toMatchObject({ error: 'PROJECT_COMMIT_MISMATCH' });
	expect((await getPlatforms(deps, 'secret-proj')).status).toBe(404);
});

test('never leaks Harness platforms for an authorized non-harness imported project', async () => {
	const imported: TrustedOwnerProject = {
		source: 'prototype-bundle',
		projectId: 'my-import',
		ownerId: 'owner-1',
		name: 'My Import',
		revision: 'b'.repeat(64),
		allowedHosts: ['hub.example'],
		appProject: null
	};
	const deps = {
		ownerId: 'owner-1',
		sessions: sessionsFor(makeSession('owner-1')),
		resolveProject: async (id: string) => (id === 'my-import' ? imported : null)
	};
	const listRes = await getPlatforms(deps, 'my-import');
	expect(listRes.status).toBe(200);
	expect(await listRes.json()).toEqual({
		projectId: 'my-import',
		revision: 'b'.repeat(64),
		platforms: []
	});
	expect((await getDetail(deps, 'my-import', 'ios')).status).toBe(404);
});

test('rejects a project resolver that returns another project owned by the same person', async () => {
	const deps = { ...ownerDeps(), resolveProject: async () => trustedHarness };
	expect((await getPlatforms(deps, 'other')).status).toBe(409);
});

test('passes stored platform release records to GET list and detail without leaking ownerId', async () => {
	const rec = {
		platform: 'ios' as const,
		version: '1.0.2',
		build: 'Build 431, TestFlight',
		recordedAt: '2026-12-20T18:00:00.000Z',
		status: 'Live'
	};
	const releaseStore = {
		listReleases: async (id: string) => (id === 'harness' ? [rec] : []),
		getRelease: async () => null,
		readRelease: async () => ({ record: null, etag: null }),
		draftRelease: () => {
			throw new Error('unexpected write');
		},
		putRelease: async () => {
			throw new Error('unexpected write');
		}
	};
	const deps = { ...ownerDeps(), releaseStore };
	const list = (await (await getPlatforms(deps)).json()) as { platforms: Array<{ id: string }> };
	const { platform: _platform, ...expected } = rec;
	expect(list.platforms.find((p) => p.id === 'ios')).toMatchObject({ id: _platform, ...expected });
	expect(list.platforms.find((p) => p.id === 'macos')).toMatchObject({
		version: null,
		build: null,
		recordedAt: null,
		status: 'Release unknown'
	});
	const detail = (await (await getDetail(deps, 'harness', 'ios')).json()) as { platform: object };
	expect(detail.platform).toMatchObject({ id: 'ios', version: '1.0.2', status: 'Live' });
	expect(JSON.stringify(list)).not.toContain('owner-1');
});
