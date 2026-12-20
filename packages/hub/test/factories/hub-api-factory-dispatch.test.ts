import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { expect, onTestFinished, test, vi } from 'vitest';
import { sessionRecord } from '../support/authStoreContract';
import * as overviewPolicy from '../../src/routes/api/tracker-overview/trackerOverviewPolicy';
import { readLiveProjectParts } from '../../src/lib/explorer/readLiveProjectParts';
import {
	dispatchHubApiFactory,
	HUB_API_FACTORY_BINDINGS
} from '../../src/lib/factories/hubApiFactoryDispatch';
import { GET as exploreGet } from '../../src/routes/api/explore/+server';

const HUB_ROOT = resolve(import.meta.dirname, '../..');
const REPO_ROOT = resolve(HUB_ROOT, '../..');
const ROUTES_DIR = join(HUB_ROOT, 'src', 'routes');

function listServerRoutes(dir: string): string[] {
	const out: string[] = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const full = join(dir, entry.name);
		if (entry.isDirectory()) out.push(...listServerRoutes(full));
		else if (entry.name === '+server.ts') out.push(full);
	}
	return out.sort();
}

test('every Hub +server.ts route is a thin bare-bones factory-dispatch wrapper', () => {
	const routes = listServerRoutes(ROUTES_DIR);
	expect(routes.length).toBeGreaterThanOrEqual(21);
	for (const file of routes) {
		const rel = relative(HUB_ROOT, file).replace(/\\/g, '/');
		const source = readFileSync(file, 'utf8');
		const lines = source.trim().split('\n');
		expect(lines.length, `${rel} should stay thin (<= 15 lines)`).toBeLessThanOrEqual(15);
		const delegatesToFactory =
			/createFactoryRouteHandler\(['"]([A-Za-z]+Factory)['"]/.test(source) ||
			/serveExplore(Parts|Screenshot)/.test(source);
		expect(delegatesToFactory, `${rel} must delegate to a registered factory`).toBe(true);
	}
});

test('every bound backend API factory has a registered design and appears in Explore with contract and Used by', () => {
	const snapshot = readLiveProjectParts(REPO_ROOT);
	const byName = new Map(snapshot.factories.map((f) => [f.name, f]));

	for (const binding of HUB_API_FACTORY_BINDINGS) {
		const specPath = join(REPO_ROOT, 'designs', 'factories', binding.factory, 'factory.json');
		expect(existsSync(specPath), `missing design for ${binding.factory}`).toBe(true);
		const entry = byName.get(binding.factory);
		expect(entry, `${binding.factory} missing from Explore snapshot`).toBeDefined();
		if (!entry) continue;
		expect(entry.status).toBe('Complete');
		expect(entry.stepCount).toBeGreaterThan(0);
		expect(entry.contract?.inputs.length).toBeGreaterThan(0);
		expect(entry.contract?.outputs.length).toBeGreaterThan(0);
		for (const route of binding.routes) {
			expect(entry.usedBy, `${binding.factory} missing Used by route ${route}`).toContain(route);
		}
	}
});

test('dispatches FeedbackServerFactory and CloudGrantsFactory through hubApiFactoryDispatch', async () => {
	const badFeedback = await dispatchHubApiFactory('FeedbackServerFactory', {
		request: new Request('https://hub.example/api/feedback', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ note: '', category: 'bug' })
		})
	});
	expect(badFeedback.status).toBe(403);

	const okFeedback = await dispatchHubApiFactory('FeedbackServerFactory', {
		request: new Request('https://hub.example/api/feedback', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ note: 'Factory dispatch works', category: 'idea', route: '/explore' })
		})
	});
	expect(okFeedback.status).toBe(403);

	const unconfiguredGrant = await dispatchHubApiFactory('CloudGrantsFactory', {
		request: new Request('https://hub.example/api/cloud-grants/request', { method: 'POST' }),
		params: { action: 'request' }
	});
	expect(unconfiguredGrant.status).toBe(503);
});

test('dispatches DownloadsFactory, HubApiGatewayFactory, and ExplorerFactory through thin routes', async () => {
	const missingDownload = await dispatchHubApiFactory(
		'DownloadsFactory',
		{
			request: new Request('https://hub.example/downloads/other.zip', { method: 'GET' }),
			url: new URL('https://hub.example/downloads/other.zip'),
			params: { asset: 'other.zip' }
		},
		'download-get'
	);
	expect(missingDownload.status).toBe(404);

	const unauthGateway = await dispatchHubApiFactory('HubApiGatewayFactory', {
		request: new Request('https://hub.example/api/unknown', { method: 'GET' }),
		platform: { env: {} } as App.Platform
	});
	expect(unauthGateway.status).toBe(401);

	const exploreRes = await exploreGet({ request: new Request('http://localhost/api/explore') });
	expect(exploreRes.status).toBe(200);
	const payload = (await exploreRes.json()) as ReturnType<typeof readLiveProjectParts>;
	expect(payload.source).toBe('live');
	for (const [name, route] of [
		['GatewayServerFactory', '/api/[...path]'],
		['SyncServerFactory', '/api/sync/v1/[...path]'],
		['DownloadsServerFactory', '/downloads/[asset]']
	] as const) {
		const owners = payload.factories.filter((factory) => factory.usedBy.includes(route));
		expect(owners.map((factory) => factory.name)).toEqual([name]);
		expect(owners[0].status).toBe('Complete');
	}
	expect(payload.factories.some((f) => f.name === 'HubApiGatewayFactory')).toBe(true);
});

test('server contracts own speech, draft, grant and protected browser URLs', () => {
	const routes = new Map(
		HUB_API_FACTORY_BINDINGS.flatMap((b) => b.routes.map((r) => [r, b.factory] as const))
	);
	expect(routes.get('/api/speech')).toBe('SpeechServerFactory');
	expect(routes.get('/api/outgoing-drafts')).toBe('MessagesServerFactory');
	expect(routes.get('/api/cloud-grants/[action]')).toBe('VaultServerFactory');
	expect(routes.get('/api/protected-browser')).toBe('SecureBrowserServerFactory');
});

test('Tasks server keeps separate methods for overview, deliveries and personal operations', async () => {
	const bindings = HUB_API_FACTORY_BINDINGS.filter(
		(entry) => entry.factory === 'TasksServerFactory'
	);
	expect(bindings.map(({ routes, methods }) => [routes[0], methods])).toEqual([
		['/api/hub-personal', ['GET', 'POST']],
		['/api/tracker-overview', ['GET', 'PUT']],
		['/api/tracker-overview/deliveries', ['GET', 'HEAD']]
	]);
	const event = { request: new Request('https://hub.example/api/tracker-overview') };
	expect((await dispatchHubApiFactory('TasksServerFactory', event, 'download-get')).status).toBe(
		404
	);
});

test('Tasks routes preserve unauthenticated denial before reading or writing', async () => {
	const overview = await import('../../src/routes/api/tracker-overview/+server');
	const deliveries = await import('../../src/routes/api/tracker-overview/deliveries/+server');
	const personal = await import('../../src/routes/api/hub-personal/+server');
	const platform = { env: { HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID: 'owner' } } as App.Platform;
	for (const [path, handlers] of [
		['tracker-overview', { GET: overview.GET, PUT: overview.PUT }],
		['tracker-overview/deliveries', { GET: deliveries.GET, HEAD: deliveries.HEAD }],
		['hub-personal', { GET: personal.GET, POST: personal.POST }]
	] as const) {
		for (const [method, handle] of Object.entries(handlers)) {
			const request = new Request('https://hub.example/api/' + path, { method });
			expect((await handle({ request, platform })).status, method + ' ' + path).toBe(401);
		}
	}
});

test('Schedules exposes only the owner-scoped read and no public alarm', async () => {
	const binding = HUB_API_FACTORY_BINDINGS.find((b) => b.routes.includes('/api/schedules'));
	expect(binding).toEqual({
		factory: 'SchedulesServerFactory',
		methods: ['GET'],
		routes: ['/api/schedules']
	});
	const route = await import('../../src/routes/api/schedules/+server');
	expect(Object.keys(route)).toEqual(['GET']);
	const response = await route.GET({ request: new Request('https://hub.example/api/schedules') });
	expect(response.status).toBe(404);
	expect(response.headers.get('cache-control')).toContain('no-store');
});

test('every factory route declares its URL and HTTP method in the manifest', () => {
	for (const file of listServerRoutes(ROUTES_DIR)) {
		const route =
			'/' +
			relative(ROUTES_DIR, file)
				.replace(/\\/g, '/')
				.replace(/\([^)]+\)\//g, '')
				.replace('/+server.ts', '');
		const source = readFileSync(file, 'utf8');
		for (const [, method, name] of source.matchAll(
			/export const (GET|POST|HEAD|PUT|DELETE|PATCH)\s*=\s*createFactoryRouteHandler\(\s*['"]([A-Za-z]+Factory)['"]/g
		)) {
			const found = HUB_API_FACTORY_BINDINGS.some(
				(b) => b.factory === name && b.routes.includes(route) && b.methods.includes(method)
			);
			expect.soft(found, method + ' ' + route + ' via ' + name).toBe(true);
		}
	}
});

test('computer list and mode dispatch use the owner gate before any upstream call', async () => {
	const list = await import('../../src/routes/api/computers/+server');
	const mode = await import('../../src/routes/api/computers/[id]/mode/+server');
	const url = 'https://hub.example/api/computers';
	const read = await list.GET({ request: new Request(url) });
	const write = await mode.POST({
		request: new Request(url + '/desk/mode', { method: 'POST' }),
		params: { id: 'desk' }
	});
	for (const response of [read, write]) {
		expect(response.status).toBe(404);
		expect(response.headers.get('cache-control')).toContain('no-store');
	}
});

test.each([
	['another actor', 'other', 'projects', 403],
	['project-only owner', 'owner', 'project:example', 403],
	['workspace owner', 'owner', 'projects', 503]
] as const)(
	'Tasks personal route isolates an attempted task write for %s',
	async (_label, actorId, resource, status) => {
		const { GET, POST } = await import('../../src/routes/api/hub-personal/+server');
		const actor = { ...sessionRecord().actor, id: actorId };
		const sessions = vi.spyOn(overviewPolicy, 'overviewSessions').mockReturnValue({
			resolve: async () => sessionRecord({ actor, resource })
		});
		onTestFinished(() => sessions.mockRestore());
		const platform = {
			env: { HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID: 'owner', HARNESS_PERSONAL_MOCK: '0' }
		} as App.Platform;
		const url = 'https://hub.example/api/hub-personal';
		const request = new Request(url, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ action: 'task-create', scope: 'personal', title: 'Private errand' })
		});
		const write = await POST({ request, platform });
		expect(write.status).toBe(status);
		expect(request.bodyUsed).toBe(false);
		expect(await write.json()).toEqual({
			error: status === 403 ? 'forbidden' : 'personal-unavailable'
		});
		const read = await GET({ request: new Request(url), platform });
		expect(read.status).toBe(status === 403 ? 403 : 200);
		expect(read.headers.get('cache-control')).toContain('no-store');
		if (status === 403) expect(await read.json()).toEqual({ error: 'forbidden' });
		else expect(await read.json()).toMatchObject({ mock: false, replyTasks: [], reminders: [] });
	}
);
