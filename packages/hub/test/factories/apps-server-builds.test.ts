import { expect, test } from 'vitest';
import {
	deployedHubProject,
	listProjectBuilds,
	prepareBuildOpenIntent
} from '../../src/lib/factories/AppsServerFactory';
import type { AppsProjectRecord } from '../../src/lib/factories/AppsServerFactory.types';
import { OWNER } from '../support/trackerOverviewFixture';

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

test('listProjectBuilds masks non-members, orders newest-first and computes fallback', () => {
	const project = sampleBuildProject();
	expect(listProjectBuilds(project, 'outsider')).toMatchObject({
		ok: false,
		code: 'PROJECT_NOT_FOUND'
	});
	expect(listProjectBuilds({ ...project, builds: undefined }, OWNER.id)).toEqual({
		ok: true,
		data: { projectId: 'proj-atlas', revision: 'rev-9', builds: [] }
	});
	const listed = listProjectBuilds(project, 'member-1');
	expect(listed.ok).toBe(true);
	if (!listed.ok) return;
	expect(listed.data.builds.map((b) => b.version)).toEqual([
		'2.15.1',
		'2.15.0',
		'2.14.9',
		'2.14.0'
	]);
	expect(listed.data.builds[0]).toMatchObject({
		address: 'https://staging.atlas.example',
		openable: true,
		environments: ['staging']
	});
	expect(listed.data.builds[2]).toMatchObject({
		openable: false,
		address: null,
		nearestOpenableVersion: '2.15.0'
	});
	expect(listed.data.builds[3]).toMatchObject({
		openable: false,
		unavailableReason: 'Retired build image',
		nearestOpenableVersion: '2.15.0'
	});
});

test('prepareBuildOpenIntent rejects invalid, missing, stale, hidden and unopenable builds', () => {
	const project = sampleBuildProject();
	const run = (patch: Partial<Parameters<typeof prepareBuildOpenIntent>[0]>) =>
		prepareBuildOpenIntent({
			project,
			actorId: OWNER.id,
			version: '2.15.1',
			expectedRevision: 'rev-9',
			...patch
		});
	expect(run({ version: '../etc/passwd' })).toMatchObject({ ok: false, code: 'BUILD_NOT_FOUND' });
	expect(run({ version: '9.9.9' })).toMatchObject({ ok: false, code: 'BUILD_NOT_FOUND' });
	expect(run({ expectedRevision: 'rev-8' })).toMatchObject({
		ok: false,
		code: 'REVISION_CONFLICT'
	});
	expect(run({ project: { ...project, shownInHub: false } })).toMatchObject({
		ok: false,
		code: 'APP_NOT_SHOWN_IN_HUB'
	});
	expect(run({ version: '2.14.0' })).toMatchObject({
		ok: false,
		code: 'BUILD_UNAVAILABLE',
		nearestOpenableVersion: '2.15.0'
	});
});

test('prepareBuildOpenIntent returns typed intent and replays matching idempotency key', () => {
	const project = sampleBuildProject();
	const fresh = prepareBuildOpenIntent({
		project,
		actorId: OWNER.id,
		version: '2.15.1',
		expectedRevision: 'rev-9',
		approval: { approved: true, approvedBy: 'daniel', environment: 'build', version: '2.15.1' },
		idempotencyKey: 'open-2151'
	});
	expect(fresh.ok).toBe(true);
	if (!fresh.ok) return;
	expect(fresh.data).toMatchObject({
		action: 'open',
		version: '2.15.1',
		commit: '9f3c2ab',
		approvedBy: 'daniel',
		replayed: false,
		typedIntentOnly: true,
		liveCall: false,
		executedProductionAction: false
	});
	const replay = prepareBuildOpenIntent({
		project,
		actorId: OWNER.id,
		version: '2.15.1',
		expectedRevision: 'rev-9',
		idempotencyKey: 'open-2151',
		existingIntents: { 'open-2151': fresh.data }
	});
	expect(replay).toMatchObject({ ok: true, data: { replayed: true, idempotencyKey: 'open-2151' } });
});

test('a stamped Harness deployment lists its actual commit and reopens only the matching revision', () => {
	const config = {
		HARNESS_ENVIRONMENT: 'staging',
		HARNESS_PUBLIC_ORIGIN: 'https://preview.example.test'
	};
	const commit = 'a'.repeat(40);
	const builtAt = '2026-12-20T18:30:00.000Z';
	const version = '0.1.0-' + commit + '.' + Date.parse(builtAt);
	const project = deployedHubProject('harness', OWNER.id, config, version)!;
	expect(listProjectBuilds(project, OWNER.id)).toMatchObject({
		ok: true,
		data: { builds: [{ version, commit, builtAt, openable: true }] }
	});
	const cmd = {
		project,
		actorId: OWNER.id,
		version,
		expectedRevision: version,
		idempotencyKey: 'open-current'
	};
	expect(prepareBuildOpenIntent(cmd)).toMatchObject({
		ok: true,
		data: {
			version,
			commit,
			address: config.HARNESS_PUBLIC_ORIGIN,
			executedProductionAction: false
		}
	});
	expect(prepareBuildOpenIntent({ ...cmd, expectedRevision: 'old' })).toMatchObject({
		ok: false,
		code: 'REVISION_CONFLICT'
	});
	expect(deployedHubProject('harness', OWNER.id, config, 'local')?.builds).toBeUndefined();
});
