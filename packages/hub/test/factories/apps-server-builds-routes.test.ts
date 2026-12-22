import { expect, test } from 'vitest';
import type { AppsProjectRecord } from '../../src/lib/factories/AppsServerFactory.types';
import { createAppsBucketStore } from '../../src/routes/api/projects/[project]/apps/appsStore';
import { GET as buildsGet } from '../../src/routes/api/projects/[project]/apps/builds/+server';
import { POST as buildOpenPost } from '../../src/routes/api/projects/[project]/apps/builds/[version]/open/+server';
import { serveAppsServer } from '../../src/routes/api/projects/[project]/apps/serveApps';
import { overviewKey } from '../../src/routes/api/tracker-overview/trackerOverviewCache';
import type { OverviewBucket } from '../../src/routes/api/tracker-overview/trackerOverviewCache.types';
import { ORIGIN } from '../support/authFixture';
import { OTHER, OWNER, overviewFixture } from '../support/trackerOverviewFixture';

const sampleBuildProject = (ownerId = OWNER.id): AppsProjectRecord => ({
	id: 'proj-atlas',
	name: 'Atlas',
	ownerId,
	memberIds: ['member-1'],
	allowedHosts: ['staging.atlas.example', 'atlas.example', 'b215.atlas.example'],
	shownInHub: true,
	revision: 'rev-9',
	environments: [
		{ environment: 'prod', address: 'https://atlas.example', version: '2.15.0', health: 'healthy' },
		{
			environment: 'staging',
			address: 'https://staging.atlas.example',
			version: '2.15.1',
			health: 'healthy'
		}
	],
	builds: [
		{
			version: '2.14.0',
			commit: '61fe2b8',
			builtAt: '2026-12-10T09:00:00Z',
			note: 'Retired',
			openable: false,
			unavailableReason: 'Retired build image'
		},
		{
			version: '2.15.1',
			commit: '9f3c2ab',
			builtAt: '2026-12-20T09:10:00Z',
			note: 'Download files'
		},
		{
			version: '2.14.9',
			commit: 'a07d5c3',
			builtAt: '2026-12-15T12:00:00Z',
			note: 'Unsafe host',
			address: 'https://evil.example/app'
		},
		{
			version: '2.15.0',
			commit: '4be81d0',
			builtAt: '2026-12-19T14:00:00Z',
			note: 'Phone files',
			address: 'https://b215.atlas.example'
		}
	]
});

async function projectKey(ownerId: string, projectId: string): Promise<string> {
	const ownerFile = (await overviewKey(ownerId))
		.split('/')
		.at(-1)!
		.replace(/\.json$/, '');
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(projectId));
	const hashed = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
	return `apps-server/v1/${ownerFile}/projects/${hashed}.json`;
}

const postOpen = (version: string, body: unknown, headers: Record<string, string> = {}) =>
	new Request(`${ORIGIN}/api/projects/proj-atlas/apps/builds/${encodeURIComponent(version)}/open`, {
		method: 'POST',
		headers: { origin: ORIGIN, 'content-type': 'application/json', ...headers },
		body: JSON.stringify(body)
	});

async function setupRouteFixture() {
	const f = overviewFixture();
	await f.bucket.put(
		await projectKey(OWNER.id, 'proj-atlas'),
		JSON.stringify(sampleBuildProject())
	);
	const store = createAppsBucketStore(
		f.bucket as unknown as OverviewBucket,
		OWNER.id,
		f.homeDeps().now
	);
	return {
		deps: { ownerId: OWNER.id, sessions: f.homeDeps().sessions, store },
		owner: { authorization: `Bearer ${await f.native(OWNER)}` },
		other: { authorization: `Bearer ${await f.native(OTHER)}` },
		getUrl: `${ORIGIN}/api/projects/proj-atlas/apps/builds`
	};
}

test('apps/builds routes mask unauth and block bad method, origin and body', async () => {
	const { deps, owner, other, getUrl } = await setupRouteFixture();
	const unauthGet = await buildsGet({ request: new Request(getUrl), params: { project: 'p' } });
	expect(unauthGet.status).toBe(404);
	const unauthPost = await buildOpenPost({
		request: postOpen('2.15.1', { expectedRevision: 'rev-9' }),
		params: { project: 'p', version: '2.15.1' }
	});
	expect(unauthPost.status).toBe(404);
	const otherGet = await serveAppsServer(new Request(getUrl, { headers: other }), 'builds', deps, {
		project: 'proj-atlas'
	});
	expect(otherGet.status).toBe(404);
	const badMethod = await serveAppsServer(
		new Request(getUrl, { method: 'POST', headers: owner }),
		'builds',
		deps,
		{ project: 'proj-atlas' }
	);
	expect(badMethod.status).toBe(405);
	const cross = await serveAppsServer(
		postOpen('2.15.1', { expectedRevision: 'rev-9' }, { ...owner, origin: 'https://x.y' }),
		'build-open',
		deps,
		{ project: 'proj-atlas', version: '2.15.1' }
	);
	expect(cross.status).toBe(403);
	const spoof = await serveAppsServer(
		postOpen('2.15.1', { expectedRevision: 'rev-9', approval: true }, owner),
		'build-open',
		deps,
		{ project: 'proj-atlas', version: '2.15.1' }
	);
	expect(spoof.status).toBe(400);
});

test('apps/builds open reports nearestOpenableVersion and replays idempotent intents', async () => {
	const { deps, owner, getUrl } = await setupRouteFixture();
	const list = await serveAppsServer(new Request(getUrl, { headers: owner }), 'builds', deps, {
		project: 'proj-atlas'
	});
	expect(list.status).toBe(200);
	const listed = (await list.json()) as { builds: { version: string }[] };
	expect(listed.builds.map((b) => b.version)).toEqual(['2.15.1', '2.15.0', '2.14.9', '2.14.0']);
	const unavail = await serveAppsServer(
		postOpen('2.14.0', { expectedRevision: 'rev-9' }, owner),
		'build-open',
		deps,
		{ project: 'proj-atlas', version: '2.14.0' }
	);
	expect(unavail.status).toBe(409);
	expect(await unavail.json()).toMatchObject({
		error: 'BUILD_UNAVAILABLE',
		nearestOpenableVersion: '2.15.0'
	});
	const body = { expectedRevision: 'rev-9', idempotencyKey: 'open-route-1' };
	const open = () =>
		serveAppsServer(postOpen('2.15.1', body, owner), 'build-open', deps, {
			project: 'proj-atlas',
			version: '2.15.1'
		});
	expect((await open()).status).toBe(202);
	expect(await (await open()).json()).toMatchObject({ intent: { replayed: true } });
});

test('only a verified native project grant can open a build without a browser origin', async () => {
	const { deps, owner } = await setupRouteFixture();
	const open = () => {
		const request = postOpen('2.15.1', { expectedRevision: 'rev-9' }, owner);
		request.headers.delete('origin');
		return request;
	};
	const params = { project: 'proj-atlas', version: '2.15.1' };
	const mixed = open();
	mixed.headers.set('cookie', 'unrelated=1');
	expect((await serveAppsServer(mixed, 'build-open', deps, params)).status).toBe(403);
	const foreign = open();
	foreign.headers.set('origin', 'https://other.example');
	expect((await serveAppsServer(foreign, 'build-open', deps, params)).status).toBe(403);
	expect((await serveAppsServer(open(), 'build-open', deps, params)).status).toBe(202);
});
