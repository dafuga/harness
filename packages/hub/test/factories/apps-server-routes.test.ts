import { expect, test } from 'vitest';
import type {
	AppsProjectRecord,
	AppsReleaseIntent,
	AppsReleaseOutcome
} from '../../src/lib/factories/AppsServerFactory.types';
import { dispatchHubApiFactory } from '../../src/lib/factories/hubApiFactoryDispatch';
import type { SessionRecord } from '../../src/models/accounts-access/HubAuthStore.types';
import { serveAppsServer } from '../../src/routes/api/projects/[project]/apps/serveApps';
import type { AppsRouteStore } from '../../src/routes/api/projects/[project]/apps/serveApps.types';

const ORIGIN = 'https://hub.example';
const baseProject: AppsProjectRecord = {
	id: 'proj-atlas',
	name: 'Atlas',
	ownerId: 'owner-1',
	memberIds: ['member-1'],
	allowedHosts: ['dev.atlas.example', 'staging.atlas.example', 'atlas.example'],
	shownInHub: true,
	revision: 'rev-3',
	environments: [
		{ environment: 'prod', address: 'https://atlas.example', version: '1.2.0', health: 'healthy' },
		{
			environment: 'staging',
			address: 'https://staging.atlas.example',
			version: '1.3.0',
			health: 'asleep',
			asleep: true
		}
	]
};

const makeSession = (
	actorId: string,
	kind: 'browser' | 'native' = 'browser',
	resource: 'projects' | 'other' = 'projects'
) =>
	({
		id: 'sess-1',
		actor: { id: actorId, email: `${actorId}@example.com`, name: actorId },
		kind,
		resource,
		createdAt: Date.now() - 1000,
		expiresAt: Date.now() + 60_000,
		revokedAt: null
	}) as unknown as SessionRecord;

function makeStore(project: AppsProjectRecord | null = baseProject): AppsRouteStore {
	const intents: Record<string, AppsReleaseIntent> = {};
	const outcomes: Record<string, AppsReleaseOutcome> = {};
	return {
		getProject: async (id) => (project && project.id === id ? project : null),
		getIntent: async (key) => intents[key] ?? null,
		getOutcome: async (key) => outcomes[key] ?? null,
		saveIntent: async (intent) => void (intents[intent.idempotencyKey] = intent),
		saveOutcome: async (outcome) => void (outcomes[outcome.idempotencyKey] = outcome)
	};
}

const sessionsFor = (session: SessionRecord | null) => ({ resolve: async () => session });
const post = (env: string, action: string, body: unknown, origin = ORIGIN) =>
	new Request(`${ORIGIN}/api/projects/proj-atlas/apps/${env}/${action}`, {
		method: 'POST',
		headers: { origin, 'content-type': 'application/json' },
		body: JSON.stringify(body)
	});

test('masks unauthenticated, wrong-resource and non-member callers as 404 private no-store', async () => {
	const store = makeStore();
	const cases = [
		sessionsFor(null),
		sessionsFor(makeSession('owner-1', 'native', 'other')),
		sessionsFor(makeSession('outsider'))
	];
	for (const sessions of cases) {
		const res = await serveAppsServer(
			new Request(`${ORIGIN}/api/projects/proj-atlas/apps`),
			'list',
			{ sessions, store },
			{ project: 'proj-atlas' }
		);
		expect(res.status).toBe(404);
		expect(res.headers.get('cache-control')).toContain('no-store');
	}
	const badOp = await dispatchHubApiFactory(
		'AppsServerFactory',
		{ request: new Request(`${ORIGIN}/api/projects/proj-atlas/apps`) },
		'download-get'
	);
	expect(badOp.status).toBe(404);
});

test('returns ordered environments for members and rejects wrong methods or origins', async () => {
	const deps = { sessions: sessionsFor(makeSession('member-1')), store: makeStore() };
	const listRes = await serveAppsServer(
		new Request(`${ORIGIN}/api/projects/proj-atlas/apps`),
		'list',
		deps,
		{ project: 'proj-atlas' }
	);
	expect(listRes.status).toBe(200);
	expect(await listRes.json()).toMatchObject({ projectId: 'proj-atlas', revision: 'rev-3' });
	const badMethod = await serveAppsServer(
		new Request(`${ORIGIN}/api/projects/proj-atlas/apps`, { method: 'DELETE' }),
		'list',
		deps,
		{ project: 'proj-atlas' }
	);
	expect(badMethod.status).toBe(405);
	const body = { versionToRelease: '1.3.0', expectedRevision: 'rev-3' };
	const crossOrigin = await serveAppsServer(
		post('staging', 'start', body, 'https://evil.example'),
		'start',
		deps,
		{ project: 'proj-atlas', env: 'staging' }
	);
	expect(crossOrigin.status).toBe(403);
});

test('guards asleep open and hidden Hub app targets', async () => {
	const deps = { sessions: sessionsFor(makeSession('owner-1')), store: makeStore() };
	const asleep = await serveAppsServer(
		post('staging', 'open', { versionToRelease: '1.3.0', expectedRevision: 'rev-3' }),
		'open',
		deps,
		{ project: 'proj-atlas', env: 'staging' }
	);
	expect(asleep.status).toBe(409);
	expect(await asleep.json()).toMatchObject({
		error: 'ENVIRONMENT_ASLEEP',
		recoveryAction: 'offer-start'
	});
	const hiddenDeps = {
		sessions: sessionsFor(makeSession('owner-1')),
		store: makeStore({ ...baseProject, shownInHub: false })
	};
	const hidden = await serveAppsServer(
		post('prod', 'open', { versionToRelease: '1.2.0', expectedRevision: 'rev-3' }),
		'open',
		hiddenDeps,
		{ project: 'proj-atlas', env: 'prod' }
	);
	expect(hidden.status).toBe(403);
	expect(await hidden.json()).toMatchObject({
		error: 'APP_NOT_SHOWN_IN_HUB',
		openInSecureBrowser: true
	});
});

test('enforces production approval, rollback and idempotent replay on release', async () => {
	const deps = { sessions: sessionsFor(makeSession('owner-1')), store: makeStore() };
	const noApproval = await serveAppsServer(
		post('production', 'release', { versionToRelease: '1.3.0', expectedRevision: 'rev-3' }),
		'release',
		deps,
		{ project: 'proj-atlas', env: 'production' }
	);
	expect(noApproval.status).toBe(403);
	const rollbackBody = {
		versionToRelease: '1.3.0',
		expectedRevision: 'rev-3',
		idempotencyKey: 'http-rel-001',
		newVersionStarts: false,
		approval: { approved: true, approvedBy: 'daniel', environment: 'production', version: '1.3.0' }
	};
	const rolledBack = await serveAppsServer(
		post('production', 'release', rollbackBody),
		'release',
		deps,
		{ project: 'proj-atlas', env: 'production' }
	);
	expect(rolledBack.status).toBe(422);
	expect(await rolledBack.json()).toMatchObject({
		error: 'NEW_VERSION_DOES_NOT_START',
		outcome: { outcome: 'rolled-back', restoredVersion: '1.2.0', executedProductionAction: false }
	});
	const replay = await serveAppsServer(
		post('production', 'release', rollbackBody),
		'release',
		deps,
		{ project: 'proj-atlas', env: 'production' }
	);
	expect(replay.status).toBe(200);
	expect(await replay.json()).toMatchObject({
		intent: { replayed: true },
		outcome: { replayed: true, outcome: 'rolled-back', restoredVersion: '1.2.0' }
	});
});
