import { expect, test, vi } from 'vitest';
import type { AppsProjectRecord } from '../../src/lib/factories/AppsServerFactory.types';
import { createAppsBucketStore } from '../../src/routes/api/projects/[project]/apps/appsStore';
import {
	handleAppsOperation,
	serveAppsServer
} from '../../src/routes/api/projects/[project]/apps/serveApps';
import { overviewKey } from '../../src/routes/api/tracker-overview/trackerOverviewCache';
import type { OverviewBucket } from '../../src/routes/api/tracker-overview/trackerOverviewCache.types';
import { OTHER, OWNER, overviewFixture } from '../support/trackerOverviewFixture';
import { ORIGIN } from '../support/authFixture';

async function shaHex(value: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function seedKey(ownerId: string, section: string, ...parts: string[]): Promise<string> {
	const ownerFile = (await overviewKey(ownerId))
		.split('/')
		.at(-1)!
		.replace(/\.json$/, '');
	const hashed = await Promise.all(parts.map(shaHex));
	return `apps-server/v1/${ownerFile}/${section}/${hashed.join('/')}.json`;
}

const projectFor = (ownerId = OWNER.id): AppsProjectRecord => ({
	id: 'proj-atlas',
	name: 'Atlas',
	ownerId,
	memberIds: [],
	allowedHosts: ['atlas.example', 'staging.atlas.example'],
	shownInHub: true,
	revision: 'rev-5',
	environments: [
		{ environment: 'prod', address: 'https://atlas.example', version: '2.0.0', health: 'healthy' },
		{
			environment: 'staging',
			address: 'https://staging.atlas.example',
			version: '2.1.0',
			health: 'healthy'
		}
	]
});

const postJson = (path: string, body: unknown, headers: Record<string, string> = {}) =>
	new Request(`${ORIGIN}${path}`, {
		method: 'POST',
		headers: { origin: ORIGIN, 'content-type': 'application/json', ...headers },
		body: JSON.stringify(body)
	});

test('createAppsBucketStore isolates owners and fails closed on tampered or expired records', async () => {
	const f = overviewFixture();
	const bucket = f.bucket as unknown as OverviewBucket;
	const project = projectFor(OWNER.id);
	await f.bucket.put(await seedKey(OWNER.id, 'projects', 'proj-atlas'), JSON.stringify(project));
	await f.bucket.put(
		await seedKey(OWNER.id, 'projects', 'wrong-owner'),
		JSON.stringify({ ...project, id: 'wrong-owner', ownerId: OTHER.id })
	);
	await f.bucket.put(
		await seedKey(OWNER.id, 'approvals', 'proj-atlas', 'production', '2.1.0'),
		JSON.stringify({
			projectId: 'proj-atlas',
			approved: true,
			approvedBy: 'daniel',
			environment: 'production',
			version: '2.1.0',
			expiresAt: new Date(f.homeDeps().now - 1000).toISOString()
		})
	);
	await f.bucket.put(
		await seedKey(OWNER.id, 'receipts', 'proj-atlas', 'rel-bad-date'),
		JSON.stringify({
			projectId: 'proj-atlas',
			environment: 'production',
			versionToRelease: '2.1.0',
			idempotencyKey: 'rel-bad-date',
			newVersionStarts: true,
			recordedAt: 'not-a-date'
		})
	);
	await f.bucket.put(
		await seedKey(OWNER.id, 'projects', 'no-hosts'),
		JSON.stringify({ ...project, id: 'no-hosts', allowedHosts: [] })
	);
	await f.bucket.put(
		await seedKey(OWNER.id, 'projects', 'missing-hosts'),
		JSON.stringify({ ...project, id: 'missing-hosts', allowedHosts: undefined })
	);
	const ownerStore = createAppsBucketStore(bucket, OWNER.id, f.homeDeps().now);
	const otherStore = createAppsBucketStore(bucket, OTHER.id, f.homeDeps().now);
	expect(await ownerStore.getProject('proj-atlas')).toEqual(project);
	expect(await otherStore.getProject('proj-atlas')).toBeNull();
	expect(await ownerStore.getProject('wrong-owner')).toBeNull();
	expect(await ownerStore.getProject('no-hosts')).toBeNull();
	expect(await ownerStore.getProject('missing-hosts')).toBeNull();
	expect(await ownerStore.getApproval!('proj-atlas', 'prod', '2.1.0')).toBeNull();
	expect(await ownerStore.getReceipt!('proj-atlas', 'rel-bad-date')).toBeNull();
});

test('actual handleAppsOperation fails closed when unauthenticated or CACHE is absent', async () => {
	const f = overviewFixture();
	const read = vi.spyOn(f.bucket, 'get');
	const unauth = await handleAppsOperation(
		{
			request: new Request(`${ORIGIN}/api/projects/proj-atlas/apps`),
			params: { project: 'proj-atlas' },
			platform: {
				env: {
					CACHE: f.bucket,
					HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID: OWNER.id
				}
			} as unknown as App.Platform
		},
		'apps-list'
	);
	expect(unauth.status).toBe(404);
	expect(unauth.headers.get('cache-control')).toContain('no-store');
	expect(read).not.toHaveBeenCalled();

	const deps = { ...f.homeDeps(), store: null };
	const noStore = await serveAppsServer(
		new Request(`${ORIGIN}/api/projects/proj-atlas/apps`, {
			headers: { authorization: `Bearer ${await f.native(OWNER)}` }
		}),
		'list',
		deps,
		{ project: 'proj-atlas' }
	);
	expect(noStore.status).toBe(503);
	expect(await noStore.json()).toEqual({ error: 'unavailable' });
});

test('owner bucket store isolates non-members and returns real environments for owner', async () => {
	const f = overviewFixture();
	const bucket = f.bucket as unknown as OverviewBucket;
	await f.bucket.put(
		await seedKey(OWNER.id, 'projects', 'proj-atlas'),
		JSON.stringify(projectFor(OWNER.id))
	);
	const deps = {
		ownerId: OWNER.id,
		sessions: f.homeDeps().sessions,
		store: createAppsBucketStore(bucket, OWNER.id, f.homeDeps().now)
	};
	const otherRead = await serveAppsServer(
		new Request(`${ORIGIN}/api/projects/proj-atlas/apps`, {
			headers: { authorization: `Bearer ${await f.native(OTHER)}` }
		}),
		'list',
		deps,
		{ project: 'proj-atlas' }
	);
	expect(otherRead.status).toBe(404);
	const ownerRead = await serveAppsServer(
		new Request(`${ORIGIN}/api/projects/proj-atlas/apps`, {
			headers: { authorization: `Bearer ${await f.native(OWNER)}` }
		}),
		'list',
		deps,
		{ project: 'proj-atlas' }
	);
	expect(ownerRead.status).toBe(200);
	expect(await ownerRead.json()).toMatchObject({ projectId: 'proj-atlas', revision: 'rev-5' });
});

const seedApproval = (now: number) => ({
	projectId: 'proj-atlas',
	approved: true,
	approvedBy: 'daniel',
	environment: 'production',
	version: '2.1.0',
	expiresAt: new Date(now + 60_000).toISOString()
});

const seedReceipt = (now: number) => ({
	projectId: 'proj-atlas',
	environment: 'production',
	versionToRelease: '2.1.0',
	idempotencyKey: 'live-001',
	newVersionStarts: true,
	recordedAt: new Date(now).toISOString()
});

test('release fails closed without server receipt and records only authoritative receipt', async () => {
	const f = overviewFixture();
	const now = f.homeDeps().now;
	const put = async (section: string, value: unknown, ...parts: string[]) =>
		f.bucket.put(await seedKey(OWNER.id, section, ...parts), JSON.stringify(value));
	await put('projects', projectFor(OWNER.id), 'proj-atlas');
	await put('approvals', seedApproval(now), 'proj-atlas', 'production', '2.1.0');
	const store = createAppsBucketStore(f.bucket as unknown as OverviewBucket, OWNER.id, now);
	const deps = { ownerId: OWNER.id, sessions: f.homeDeps().sessions, store };
	const ownerAuth = { authorization: `Bearer ${await f.native(OWNER)}` };
	const body = { versionToRelease: '2.1.0', expectedRevision: 'rev-5', idempotencyKey: 'live-001' };
	const call = () =>
		serveAppsServer(
			postJson('/api/projects/proj-atlas/apps/production/release', body, ownerAuth),
			'release',
			deps,
			{ project: 'proj-atlas', env: 'production' }
		);
	const pending = await call();
	expect(pending.status).toBe(503);
	expect(await pending.json()).toMatchObject({
		error: 'RECEIPT_REQUIRED',
		intent: { typedIntentOnly: true, liveCall: false, executedProductionAction: false }
	});
	expect(await store.getOutcome!('live-001')).toBeNull();
	await put('receipts', seedReceipt(now), 'proj-atlas', 'live-001');
	const released = await call();
	expect(released.status).toBe(200);
	expect(await released.json()).toMatchObject({
		intent: { replayed: true, typedIntentOnly: true, liveCall: false },
		outcome: { outcome: 'released', approvedBy: 'daniel', executedProductionAction: false }
	});
});
