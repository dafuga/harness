import {
	pageAccess,
	pageClient,
	pageGateway
} from '../../../engine/src/lib/development-tooling/pageAccess';
import registry from '../../../../designs/page-operations.json';
import rules from '../../../../designs/page-access.json';

import { expect, test } from 'vitest';
import { serveHubHome } from '../../src/routes/api/hub-home/homePolicy';
import { OTHER, OWNER, overviewFixture } from '../support/trackerOverviewFixture';
import { agent, homeRequest, id, payload, sheets } from '../support/hubHomeFixture';

function canvasAsk(attachment: {
	id: string;
	kind: string;
	title: string;
	url: string;
	bytes: number;
}) {
	return [
		{
			itemId: agent.itemId,
			agentId: agent.id,
			agentName: agent.name,
			title: agent.task,
			question: agent.question,
			since: agent.since,
			options: [
				{ label: 'Approve', effect: 'Record approval', recommended: true },
				{ label: 'Request changes', effect: 'Return feedback' }
			],
			attachments: [attachment]
		}
	];
}

test('only the signed-in owner can read a pinned canvas currently listed on Home', async () => {
	const { db, close } = await sheets();
	try {
		const hub = overviewFixture();
		const canvas = { name: 'cards', title: 'Cards', boards: [] };
		const calls: unknown[] = [];
		const serve = (request: Request) =>
			serveHubHome(request, {
				...hub.homeDeps(),
				db,
				loadDesign: async (actor, repo, ref, name) => {
					calls.push([actor.id, repo, ref, name]);
					return canvas;
				}
			});
		const cookie = await hub.browser();
		const outsider = await hub.browser(OTHER);
		const bearer = await hub.native();
		const ref = 'c'.repeat(40);
		const attachment = {
			id: 'd'.repeat(64),
			kind: 'design',
			title: 'Design canvas',
			url: `https://github.com/Example/Private/tree/${ref}/designs/cards`,
			bytes: 0
		};
		const path = `/design?id=${attachment.id}`;
		expect((await serve(homeRequest('GET', { cookie }, path))).status).toBe(404);
		const openAsks = canvasAsk(attachment);
		expect((await serve(homeRequest('PUT', { bearer }, '', { ...payload, openAsks }))).status).toBe(
			200
		);
		expect((await serve(homeRequest('GET', { cookie: outsider }, path))).status).toBe(404);
		expect((await serve(homeRequest('GET', { cookie }, path + '&ref=main'))).status).toBe(400);
		const authorized = await serve(homeRequest('GET', { cookie }, path));
		expect(authorized.headers.get('cache-control')).toBe('private, no-store');
		expect(await authorized.json()).toEqual(canvas);
		expect(await (await serve(homeRequest('GET', { bearer }, path))).json()).toEqual(canvas);
		expect(calls).toEqual(Array(2).fill([OWNER.id, 'example/private', ref, 'cards']));
		await serve(homeRequest('PUT', { bearer }, '', { ...payload, openAsks: [] }));
		expect((await serve(homeRequest('GET', { cookie }, path))).status).toBe(404);
	} finally {
		await close();
	}
});

test('workspace project reads apply the page rules before checking project membership', async () => {
	const fixture = overviewFixture({ owner: null });
	const cookie = await fixture.browser(OTHER);
	const bearer = await fixture.native();
	const calls: string[] = [];
	const projectId = '70000000-0000-4000-8000-000000000001';
	const projects = () => ({
		connect: () => ({
			api: {
				listProjects: async (actor: typeof OTHER) => {
					calls.push(actor.id);
					return [{ id: projectId }];
				},
				getProject: async (actor: typeof OTHER, id: string) => {
					calls.push(actor.id + '@' + id);
					throw Object.assign(Error('denied'), { code: 'forbidden' });
				}
			},
			projection: {
				snapshot: async () => {
					calls.push('unexpected snapshot');
					throw Error('denied');
				}
			}
		})
	});
	const query = (suffix: string, session: { cookie?: string; bearer?: string } = { cookie }) =>
		serveHubHome(homeRequest('GET', session, '?' + suffix), {
			...fixture.homeDeps(),
			projects: projects as unknown as NonNullable<
				import('../../src/routes/api/hub-home/homePolicy.types').HomeDeps['projects']
			>
		});
	const list = 'page=projects&resource=projectList';
	for (const invalid of [
		'page=plans&resource=projectList',
		'page=unknown&resource=projectList',
		list + '&owner=x',
		list + '&page=home',
		list + '&resource=projectList',
		'page=projects&resource=projectSnapshot&projectId=bad',
		'page=home&resource=providers'
	]) {
		expect((await query(invalid)).status).toBe(404);
	}
	expect((await query(list, {})).status).toBe(404);
	expect((await query(list, { bearer })).status).toBe(404);
	expect(calls).toEqual([]);
	const response = await query(list);
	expect(response.headers.get('cache-control')).toBe('private, no-store');
	expect(await response.json()).toEqual([{ id: projectId }]);
	const denied = await query('page=projects&resource=projectSnapshot&projectId=' + projectId);
	expect(denied.status).toBe(403);
	expect(calls).toEqual([OTHER.id, OTHER.id + '@' + projectId]);
});

test('page operations use only registered routes for the browser session and preserve action bodies', async () => {
	const fixture = overviewFixture();
	const cookie = await fixture.browser();
	const bearer = await fixture.native();
	const calls: { path: string; method: string; body: string }[] = [];
	const localFetch = (async (input: Request) => {
		const url = new URL(input.url);
		calls.push({ path: url.pathname + url.search, method: input.method, body: await input.text() });
		return Response.json({ accepted: true });
	}) as unknown as typeof fetch;
	async function invoke(
		query: string,
		method = 'GET',
		auth: { cookie?: string; bearer?: string } = { cookie },
		cross = false
	) {
		const request = homeRequest(
			method,
			auth,
			'?' + query,
			method === 'GET' ? undefined : { quiet: true }
		);
		if (cross) request.headers.set('origin', 'https://other.invalid');
		return serveHubHome(request, { ...fixture.homeDeps(), localFetch });
	}
	for (const query of [
		'page=plans&operation=devices',
		'page=plans&operation=linked',
		'page=plans&operation=linked&q.linked=0',
		'page=app&operation=devices',
		'page=signin&operation=apps&arg.project=x',
		'page=home&operation=devices&owner=other',
		'page=settings&operation=changeDevices',
		'page=prototype&operation=imports&q.url=other',
		'page=settings&operation=devices&page=settings'
	]) {
		expect((await invoke(query)).status).toBe(404);
	}
	const query = 'page=settings&operation=devices';
	expect((await invoke(query, 'GET', {})).status).toBe(404);
	expect((await invoke(query, 'GET', { bearer })).status).toBe(404);
	expect(
		(await invoke('page=settings&operation=changeNotifications', 'POST', { cookie }, true)).status
	).toBe(404);
	expect(calls).toEqual([]);
	expect((await invoke('page=signin&operation=sessionStatus', 'GET', {})).status).toBe(200);
	const client = pageClient(registry.execution, registry.operations)('settings', (async (
		url: string,
		init: RequestInit
	) => {
		expect(init).toMatchObject({
			credentials: 'same-origin',
			redirect: 'error',
			cache: 'no-store'
		});
		expect(url).toBe('/api/hub-home?' + query);
		return invoke(url.split('?')[1]!);
	}) as unknown as typeof fetch);
	expect((await client('/api/account/devices')).headers.get('cache-control')).toBe(
		'private, no-store'
	);
	expect((await invoke('page=plans&operation=linked&q.linked=1')).status).toBe(200);
	expect(
		(await invoke('page=app&operation=comments&arg.project=harness&q.version=abc&q.page=home'))
			.status
	).toBe(200);
	expect((await invoke('page=settings&operation=changeNotifications', 'POST')).status).toBe(200);
	expect(calls).toEqual([
		{ path: '/api/auth/status', method: 'GET', body: '' },
		{ path: '/api/account/devices', method: 'GET', body: '' },
		{ path: '/api/remote/hosts?linked=1', method: 'GET', body: '' },
		{ path: '/api/projects/harness/comments?version=abc&page=home', method: 'GET', body: '' },
		{ path: '/api/push', method: 'POST', body: '{"quiet":true}' }
	]);
});

test('only the verified platform and account can grant a page operation', async () => {
	const access = pageAccess(
		{
			...rules,
			roles: {
				editor: { settings: ['devices', 'changeDevices'] },
				viewer: { settings: ['devices'] }
			}
		},
		registry.sources,
		registry.operations
	);
	const execution = {
		...registry.execution,
		platforms: { web: ['devices'], desktop: ['devices', 'changeDevices'] }
	};
	const gateway = pageGateway(execution, registry.operations, access);
	const calls: string[] = [];
	const send = (async (input: Request) => {
		calls.push(input.method);
		return Response.json({ ok: true });
	}) as unknown as typeof fetch;
	const run = (role: string, platform: string, extra = '') =>
		gateway.handle(
			homeRequest('POST', {}, '?page=settings&operation=changeDevices' + extra, {}),
			async () => ({ actor: 'same-account', owner: 'same-account', roles: [role], platform }),
			send
		);
	for (const [role, platform] of [
		['editor', 'web'],
		['viewer', 'desktop'],
		['other', 'desktop'],
		['editor', 'unknown']
	] as const)
		expect(await run(role, platform)).toBeNull();
	expect(await run('editor', 'web', '&platform=desktop')).toBeNull();
	expect(await run('viewer', 'desktop', '&role=editor')).toBeNull();
	expect(access.grantsFor('settings', [])).toBeNull();
	expect(access.grantsFor('settings', ['viewer', 'editor'])?.write).toEqual(['changeDevices']);
	expect(access.grantsFor('settings', ['viewer'])?.write).toEqual([]);
	expect(() =>
		pageAccess(
			{ ...rules, roles: { viewer: { settings: ['bad'] } } },
			registry.sources,
			registry.operations
		)
	).toThrow();
	expect(() =>
		pageAccess({ ...rules, users: {} }, registry.sources, registry.operations)
	).toThrow();
	expect(calls).toEqual([]);
	expect((await run('editor', 'desktop'))?.status).toBe(200);
	expect(calls).toEqual(['POST']);
	expect(() =>
		pageGateway({ ...execution, platforms: { web: ['typo'] } }, registry.operations, access)
	).toThrow();
	expect(() =>
		pageGateway(
			{ ...execution, publicReads: { settings: ['changeDevices'] } },
			registry.operations,
			access
		)
	).toThrow();
});
