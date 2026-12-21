import { expect, test } from 'vitest';
import { createAppsBucketStore } from '../../src/routes/api/projects/[project]/apps/appsStore';
import { serveAppsServer } from '../../src/routes/api/projects/[project]/apps/serveApps';
import { serveCommentsServer } from '../../src/routes/api/projects/[project]/comments/serveComments';
import { ensureOwnerCommentsProject } from '../../src/routes/api/projects/[project]/comments/serveCommentsProject';
import {
	hubOriginHostname,
	normalizeOwnerAllowedHosts,
	resolveOwnerProject
} from '../../src/routes/api/projects/[project]/ownerProjectScope';
import { OTHER, OWNER } from '../support/trackerOverviewFixture';
import {
	appsProjectKey,
	commentBody,
	HUB_CONFIG,
	importProto,
	makeOwnerBucket,
	postJson,
	sampleApp,
	setupOwnerScope
} from './owner-project-scope.fixture';

test('normalizes valid hostnames and fails closed on empty or unsafe hosts and origins', () => {
	expect(normalizeOwnerAllowedHosts(['Hub.Example', 'hub.example', 'staging.example'])).toEqual([
		'hub.example',
		'staging.example'
	]);
	for (const bad of [
		undefined,
		[],
		[''],
		['*.example'],
		['https://hub.example'],
		['hub.example/path'],
		['user@hub.example'],
		['hub.example:8443'],
		['bad..host']
	]) {
		expect(normalizeOwnerAllowedHosts(bad)).toBeNull();
	}
	expect(hubOriginHostname(HUB_CONFIG)).toBe('hub.example');
	expect(
		hubOriginHostname({
			HARNESS_PUBLIC_ORIGIN: 'http://hub.example',
			HARNESS_ENVIRONMENT: 'production'
		})
	).toBeNull();
	expect(
		hubOriginHostname({
			HARNESS_PUBLIC_ORIGIN: 'http://127.0.0.1:5173',
			HARNESS_ENVIRONMENT: 'local'
		})
	).toBe('127.0.0.1');
	expect(
		hubOriginHostname({
			HARNESS_PUBLIC_ORIGIN: 'https://user@hub.example',
			HARNESS_ENVIRONMENT: 'staging'
		})
	).toBeNull();
	expect(hubOriginHostname({ HARNESS_ENVIRONMENT: 'staging' })).toBeNull();
});

test('scopes private app builds to owner and rejects non-owner and unknown hosts', async () => {
	const s = await setupOwnerScope();
	await s.bucket.put(await appsProjectKey(OWNER.id, 'proj-private'), JSON.stringify(sampleApp()));
	const appDeps = {
		ownerId: OWNER.id,
		sessions: s.f.homeDeps().sessions,
		store: createAppsBucketStore(s.bucket, OWNER.id, s.now)
	};
	const builds = await serveAppsServer(
		s.getReq('/api/projects/proj-private/apps/builds'),
		'builds',
		appDeps,
		{ project: 'proj-private' }
	);
	expect(builds.status).toBe(200);
	expect(await builds.json()).toMatchObject({ projectId: 'proj-private', revision: 'rev-1' });
	const nonOwnerBuilds = await serveAppsServer(
		s.getReq('/api/projects/proj-private/apps/builds', s.otherToken),
		'builds',
		appDeps,
		{ project: 'proj-private' }
	);
	expect(nonOwnerBuilds.status).toBe(404);
	const badHost = await serveCommentsServer(
		s.getReq('/api/projects/proj-private/comments?host=evil.example'),
		'list',
		s.commentDeps(),
		{ project: 'proj-private' }
	);
	expect(badHost.status).toBe(403);
	const nonOwnerComments = await serveCommentsServer(
		s.getReq('/api/projects/proj-private/comments?host=app.private.example', s.otherToken),
		'list',
		s.commentDeps(),
		{ project: 'proj-private' }
	);
	expect(nonOwnerComments.status).toBe(404);
});

test('syncs comments project revision on private app update while preserving comments', async () => {
	const s = await setupOwnerScope();
	await s.bucket.put(await appsProjectKey(OWNER.id, 'proj-private'), JSON.stringify(sampleApp()));
	const create = (id: string, rev: string) =>
		serveCommentsServer(
			postJson(
				'/api/projects/proj-private/comments',
				commentBody(id, 'staging::1.0.0', rev, 'app.private.example'),
				s.ownerToken
			),
			'create',
			s.commentDeps(),
			{ project: 'proj-private' }
		);
	expect((await create('c-app-1', 'rev-1')).status).toBe(202);
	await s.bucket.put(
		await appsProjectKey(OWNER.id, 'proj-private'),
		JSON.stringify(sampleApp({ revision: 'rev-2' }))
	);
	expect((await create('c-app-2', 'rev-1')).status).toBe(409);
	const listed = await serveCommentsServer(
		s.getReq('/api/projects/proj-private/comments?host=app.private.example'),
		'list',
		s.commentDeps(),
		{ project: 'proj-private' }
	);
	expect(listed.status).toBe(200);
	expect(await listed.json()).toMatchObject({ comments: [{ id: 'c-app-1' }] });
});

test('bridges imported private prototypes read-only into owner comments with hub origin scope', async () => {
	const s = await setupOwnerScope();
	const v1 = await importProto(s.bucket, s.now, '<!doctype html><html><body>v1</body></html>');
	expect(await resolveOwnerProject('nk-proto', s.ctx)).toMatchObject({
		source: 'prototype-bundle',
		projectId: 'nk-proto',
		revision: v1.revision,
		allowedHosts: ['hub.example'],
		appProject: null
	});
	expect(
		await resolveOwnerProject('nk-proto', { ...s.ctx, config: { HARNESS_ENVIRONMENT: 'staging' } })
	).toBeNull();
	expect(await resolveOwnerProject('nk-proto', { ...s.ctx, ownerId: OTHER.id })).toBeNull();
	const created = await serveCommentsServer(
		postJson(
			'/api/projects/nk-proto/comments',
			commentBody('c-proto-1', v1.revision, v1.revision, 'hub.example'),
			s.ownerToken
		),
		'create',
		s.commentDeps(),
		{ project: 'nk-proto' }
	);
	expect(created.status).toBe(202);
	expect(await created.json()).toMatchObject({
		comment: { id: 'c-proto-1', status: 'waiting' },
		bundle: { replayed: false, typedIntentOnly: true, liveCall: false }
	});
	const v2 = await importProto(
		s.bucket,
		s.now,
		'<!doctype html><html><body>v2</body></html>',
		v1.revision
	);
	const next = (await resolveOwnerProject('nk-proto', s.ctx))!;
	expect(await ensureOwnerCommentsProject(s.bucket, next)).toMatchObject({
		revision: v2.revision,
		memberIds: []
	});
	const list = await serveCommentsServer(
		s.getReq('/api/projects/nk-proto/comments?host=hub.example'),
		'list',
		s.commentDeps(),
		{ project: 'nk-proto' }
	);
	expect(list.status).toBe(200);
	expect(await list.json()).toMatchObject({ comments: [{ id: 'c-proto-1' }] });
});

test('resolves deployed harness hub consistently across apps and comments without inventing builds', async () => {
	const ctx = {
		bucket: makeOwnerBucket(),
		ownerId: OWNER.id,
		config: HUB_CONFIG,
		hubVersion: 'hub-9.9',
		now: Date.now()
	};
	const resolved = await resolveOwnerProject('harness', ctx);
	expect(resolved).toMatchObject({
		source: 'deployed-hub',
		projectId: 'harness',
		revision: 'hub-9.9',
		allowedHosts: ['hub.example']
	});
	expect(resolved?.appProject?.builds).toBeUndefined();
	expect(await resolveOwnerProject('harness', { ...ctx, ownerId: '' })).toBeNull();
	expect(
		await resolveOwnerProject('harness', {
			...ctx,
			config: { HARNESS_PUBLIC_ORIGIN: 'https://hub.example', HARNESS_ENVIRONMENT: 'local' }
		})
	).toBeNull();
});
