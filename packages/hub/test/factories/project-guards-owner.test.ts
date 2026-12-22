import { expect, test } from 'vitest';
import type { SessionRecord } from '../../src/models/accounts-access/HubAuthStore.types';
import { serveAppsServer } from '../../src/routes/api/projects/[project]/apps/serveApps';
import { serveCommentsServer } from '../../src/routes/api/projects/[project]/comments/serveComments';
import { servePlatformsServer } from '../../src/lib/factories/PlatformsServerFactory.serve';

const ORIGIN = 'https://hub.example';
const PATH = `${ORIGIN}/api/projects/harness`;
const project = {
	id: 'harness',
	source: 'deployed-hub' as const,
	projectId: 'harness',
	ownerId: 'owner-1',
	memberIds: [],
	name: 'Harness',
	revision: 'a'.repeat(40),
	allowedHosts: ['hub.example'],
	agents: [],
	environments: [],
	shownInHub: true,
	appProject: null
};
const sessionsFor = (id: string | undefined) => ({
	resolve: async () =>
		({ actor: { id }, kind: 'browser', resource: 'projects' }) as unknown as SessionRecord
});
type Call = (ownerId: string | undefined, actorId: string | undefined) => Promise<Response>;

/** Only the configured owner gets an answer; without one, nobody does. */
async function expectOwnerOnly(call: Call, success: number) {
	expect((await call(undefined, 'owner-1')).status).toBe(404);
	expect((await call('   ', 'owner-1')).status).toBe(404);
	expect((await call('owner-1', 'someone-else')).status).toBe(404);
	expect((await call('owner-1', undefined)).status).toBe(404);
	expect((await call(' owner-1 ', 'owner-1')).status).toBe(success);
}

test('apps answer only the configured owner', async () => {
	const store = { getProject: async () => project };
	await expectOwnerOnly(
		(ownerId, actorId) =>
			serveAppsServer(
				new Request(`${PATH}/apps`),
				'list',
				{ ownerId, sessions: sessionsFor(actorId), store },
				{ project: 'harness' }
			),
		200
	);
});

test('comments answer only the configured owner', async () => {
	const store = { getProject: async () => project, listComments: async () => [] };
	await expectOwnerOnly(
		(ownerId, actorId) =>
			serveCommentsServer(
				new Request(`${PATH}/comments?host=hub.example`),
				'list',
				{ ownerId, sessions: sessionsFor(actorId), store },
				{ project: 'harness' }
			),
		200
	);
});

test('platforms answer only the configured owner', async () => {
	await expectOwnerOnly(
		(ownerId, actorId) =>
			servePlatformsServer(
				new Request(`${PATH}/platforms`),
				'list',
				{ ownerId, sessions: sessionsFor(actorId), resolveProject: async () => project },
				{ project: 'harness' }
			),
		200
	);
});

test('a platform release is recorded only for the configured owner', async () => {
	const release = {
		version: '1.0.3',
		build: 'Build 1',
		recordedAt: '2026-12-20T18:00:00.000Z',
		status: 'Live',
		idempotencyKey: 'ios-post-0001'
	};
	const releaseStore = {
		getRelease: async () => null,
		readRelease: async () => ({ record: null, etag: null }),
		draftRelease: () => ({ ...release, ownerId: 'owner-1', projectId: 'harness', platform: 'ios' }),
		putRelease: async () => 'new' as const
	};
	await expectOwnerOnly(
		(ownerId, actorId) =>
			servePlatformsServer(
				new Request(`${PATH}/platforms/ios/release`, {
					method: 'POST',
					headers: { origin: ORIGIN, 'content-type': 'application/json' },
					body: JSON.stringify(release)
				}),
				'release',
				{
					ownerId,
					sessions: sessionsFor(actorId),
					resolveProject: async () => project,
					releaseStore: releaseStore as never
				},
				{ project: 'harness', platform: 'ios' }
			),
		201
	);
});
