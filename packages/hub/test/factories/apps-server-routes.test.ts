import { expect, test } from 'vitest';
import type {
	AppsApprovalRecord,
	AppsProjectRecord,
	AppsReleaseIntent,
	AppsReleaseOutcome
} from '../../src/lib/factories/AppsServerFactory.types';
import { dispatchHubApiFactory } from '../../src/lib/factories/hubApiFactoryDispatch';
import type { SessionRecord } from '../../src/models/accounts-access/HubAuthStore.types';
import type { AppsServerReceipt } from '../../src/lib/factories/AppsServerFactory.store.types';
import { serveAppsServer } from '../../src/lib/factories/AppsServerFactory.serve';
import type { AppsRouteStore } from '../../src/lib/factories/AppsServerFactory.serve.types';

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

function makeStore(
	project: AppsProjectRecord | null = baseProject,
	seeded: { approval?: AppsApprovalRecord; receipt?: AppsServerReceipt } = {}
): AppsRouteStore {
	const intents: Record<string, AppsReleaseIntent> = {};
	const outcomes: Record<string, AppsReleaseOutcome> = {};
	return {
		getProject: async (id) => (project && project.id === id ? project : null),
		getApproval: async () => seeded.approval ?? null,
		getReceipt: async (_id, key) =>
			seeded.receipt?.idempotencyKey === key ? seeded.receipt : null,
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
	for (const sessions of [
		sessionsFor(null),
		sessionsFor(makeSession('owner-1', 'native', 'other')),
		sessionsFor(makeSession('outsider'))
	]) {
		const res = await serveAppsServer(
			new Request(`${ORIGIN}/api/projects/proj-atlas/apps`),
			'list',
			{ ownerId: 'owner-1', sessions, store },
			{ project: 'proj-atlas' }
		);
		expect(res.status).toBe(404);
		expect(res.headers.get('cache-control')).toContain('no-store');
	}
	const elsewhere = await serveAppsServer(
		new Request(`${ORIGIN}/api/projects/proj-other/apps`),
		'list',
		{ ownerId: 'owner-1', sessions: sessionsFor(makeSession('owner-1')), store },
		{ project: 'proj-other' }
	);
	expect(elsewhere.status).toBe(404);
	expect(await elsewhere.json()).toMatchObject({ error: 'PROJECT_NOT_FOUND' });
	const badOp = await dispatchHubApiFactory(
		'AppsServerFactory',
		{ request: new Request(`${ORIGIN}/api/projects/proj-atlas/apps`) },
		'download-get'
	);
	expect(badOp.status).toBe(404);
	for (const deps of [
		{ ownerId: 'owner-1', sessions: sessionsFor(makeSession('member-1')), store },
		{ ownerId: '', sessions: sessionsFor(makeSession('owner-1')), store }
	]) {
		const res = await serveAppsServer(
			new Request(`${ORIGIN}/api/projects/proj-atlas/apps`),
			'list',
			deps,
			{ project: 'proj-atlas' }
		);
		expect(res.status).toBe(404);
		expect(res.headers.get('cache-control')).toContain('no-store');
	}
});

test('rejects client-provided approvals, refusals and outcomes with 400 invalid-input', async () => {
	const deps = {
		ownerId: 'owner-1',
		sessions: sessionsFor(makeSession('owner-1')),
		store: makeStore()
	};
	const base = { versionToRelease: '1.3.0', expectedRevision: 'rev-3', idempotencyKey: 'cli-0001' };
	for (const extra of [
		{
			approval: { approved: true, approvedBy: 'spoof', environment: 'production', version: '1.3.0' }
		},
		{ newVersionStarts: true },
		{ refused: true },
		{ refusedBy: 'spoof' }
	]) {
		const res = await serveAppsServer(
			post('production', 'release', { ...base, ...extra }),
			'release',
			deps,
			{ project: 'proj-atlas', env: 'production' }
		);
		expect(res.status).toBe(400);
		expect(await res.json()).toEqual({ error: 'invalid-input' });
	}
});

test('guards asleep open, hidden Hub app, wrong methods and cross-origin POST', async () => {
	const deps = {
		ownerId: 'owner-1',
		sessions: sessionsFor(makeSession('owner-1')),
		store: makeStore()
	};
	const listRes = await serveAppsServer(
		new Request(`${ORIGIN}/api/projects/proj-atlas/apps`),
		'list',
		deps,
		{ project: 'proj-atlas' }
	);
	expect(listRes.status).toBe(200);
	const badMethod = await serveAppsServer(
		new Request(`${ORIGIN}/api/projects/proj-atlas/apps`, { method: 'DELETE' }),
		'list',
		deps,
		{ project: 'proj-atlas' }
	);
	expect(badMethod.status).toBe(405);
	const crossOrigin = await serveAppsServer(
		post(
			'staging',
			'start',
			{ versionToRelease: '1.3.0', expectedRevision: 'rev-3' },
			'https://x.y'
		),
		'start',
		deps,
		{ project: 'proj-atlas', env: 'staging' }
	);
	expect(crossOrigin.status).toBe(403);
	const asleep = await serveAppsServer(
		post('staging', 'open', { versionToRelease: '1.3.0', expectedRevision: 'rev-3' }),
		'open',
		deps,
		{ project: 'proj-atlas', env: 'staging' }
	);
	expect(asleep.status).toBe(409);
	expect(await asleep.json()).toMatchObject({ error: 'ENVIRONMENT_ASLEEP' });
	const hidden = await serveAppsServer(
		post('prod', 'open', { versionToRelease: '1.2.0', expectedRevision: 'rev-3' }),
		'open',
		{ ...deps, store: makeStore({ ...baseProject, shownInHub: false }) },
		{ project: 'proj-atlas', env: 'prod' }
	);
	expect(hidden.status).toBe(403);
	expect(await hidden.json()).toMatchObject({
		error: 'APP_NOT_SHOWN_IN_HUB',
		openInSecureBrowser: true
	});
});

const routeParams = { project: 'proj-atlas', env: 'production' };

test('fails closed without server approval or receipt, and replays authoritative rollback', async () => {
	const body = { versionToRelease: '1.3.0', expectedRevision: 'rev-3', idempotencyKey: 'rel-0001' };
	const auth = { ownerId: 'owner-1', sessions: sessionsFor(makeSession('owner-1')) };
	const call = (store: AppsRouteStore) =>
		serveAppsServer(
			post('production', 'release', body),
			'release',
			{ ...auth, store },
			routeParams
		);
	expect((await call(makeStore())).status).toBe(403);
	const approval: AppsApprovalRecord = {
		approved: true,
		approvedBy: 'daniel',
		environment: 'production',
		version: '1.3.0'
	};
	const noReceipt = await call(makeStore(baseProject, { approval }));
	expect(noReceipt.status).toBe(503);
	expect(await noReceipt.json()).toMatchObject({ error: 'RECEIPT_REQUIRED' });
	const receipt: AppsServerReceipt = {
		projectId: 'proj-atlas',
		environment: 'production',
		versionToRelease: '1.3.0',
		idempotencyKey: 'rel-0001',
		newVersionStarts: false,
		recordedAt: new Date().toISOString()
	};
	const store = makeStore(baseProject, { approval, receipt });
	const rolled = await call(store);
	expect(rolled.status).toBe(422);
	expect(await rolled.json()).toMatchObject({
		error: 'NEW_VERSION_DOES_NOT_START',
		outcome: { outcome: 'rolled-back', restoredVersion: '1.2.0', executedProductionAction: false }
	});
	const replay = await call(store);
	expect(replay.status).toBe(200);
	expect(await replay.json()).toMatchObject({
		intent: { replayed: true },
		outcome: { replayed: true, outcome: 'rolled-back' }
	});
});
