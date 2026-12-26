import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { componentEngine } from '@harness/engine/components';
import { compose } from '../../../engine/src/lib/development-tooling/compose';
import { compilePage } from '../../../engine/src/lib/development-tooling/compiler';
import type { ViewPermission } from '../../../engine/src/lib/development-tooling/contracts';
import {
	canView,
	checkBindings,
	pageActions,
	checkViewPermissions,
	renderViewData,
	viewCatalog
} from '../../../engine/src/lib/development-tooling/pageActions';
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

test('the generated page checks its audience before any read, even for direct requests', async () => {
	const layout = [{ component: 'Heading' }];
	const plan = viewCatalog.parse({
		version: 1,
		pages: {
			settings: {
				name: 'SettingsPage',
				permission: ['owner'],
				actions: {},
				layout,
				queries: { devices: { operation: 'devices', select: { count: 'count' } } }
			}
		}
	}).pages.settings!;
	const access = pageAccess(rules, registry.sources, registry.operations, [], { settings: plan });
	const gateway = pageGateway(registry.execution, registry.operations, access);
	const calls: string[] = [];
	const io = async () => {
		calls.push('read');
		return { count: 1 };
	};
	const guest = { ...plan, permission: 'public' as const };
	expect(await renderViewData('settings', plan, null, true, [], io)).toBeNull();
	expect(await renderViewData('settings', plan, ['signedIn'], true, [], io)).toBeNull();
	expect(await renderViewData('settings', plan, ['owner'], false, [], io)).toBeNull();
	expect(await renderViewData('settings', guest, null, false, [], io)).toBeNull();
	expect(() => checkViewPermissions(guest, rules.roles, [])).toThrow();
	expect(() => checkViewPermissions(plan, rules.roles, ['devices'])).toThrow();
	expect(() =>
		checkViewPermissions(
			{ ...plan, layout: [{ component: 'Heading', permission: ['typo'] }] },
			rules.roles,
			[]
		)
	).toThrow();
	expect(() =>
		checkViewPermissions({ ...guest, shell: 'workspace' }, rules.roles, ['devices'])
	).toThrow();
	expect(canView(undefined, null)).toBe(false);
	const send = async () => {
		calls.push('forward');
		return Response.json({ count: 1 });
	};
	const request = () => homeRequest('GET', {}, '?page=settings&operation=devices');
	const session = async () => ({ actor: 'a', owner: 'a', roles: ['signedIn'], platform: 'web' });
	expect(await gateway.handle(request(), session, send as typeof fetch)).toBeNull();
	expect(calls).toEqual([]);
	expect(await renderViewData('settings', plan, ['owner'], true, [], io)).toEqual({
		devices: { count: 1 }
	});
	expect(calls).toEqual(['read']);
});

test('guests load a published query and generated HTML excludes hidden nested components', async () => {
	const plan = viewCatalog.parse({
		version: 1,
		pages: {
			welcome: {
				name: 'WelcomePage',
				permission: 'public',
				actions: {},
				queries: { news: { operation: 'published', select: { title: 'title' } } },
				layout: [
					{
						component: 'Frame',
						slots: {
							children: [
								{ component: 'Heading', props: { title: 'data.news.title' } },
								{ component: 'Menu', permission: 'signedIn' },
								{ component: 'Edit', permission: ['editor', 'owner'] }
							]
						}
					}
				]
			}
		}
	}).pages.welcome!;
	const execution = {
		endpoint: '/api/hub-home',
		platforms: { web: 'all' },
		publicReads: { welcome: ['published'] }
	};
	const ops = { published: { path: '/api/news', method: 'GET', query: [] } };
	const policy = pageAccess(
		{
			version: 1,
			default: 'deny',
			roles: { editor: 'all', owner: 'all' },
			pages: { welcome: { read: [], queries: ['published'], write: [] } }
		},
		[],
		ops,
		[],
		{ welcome: plan }
	);
	const gateway = pageGateway(execution, ops, policy);
	const data = await renderViewData('welcome', plan, null, false, ['published'], async (query) => {
		const response = await gateway.handle(
			homeRequest('GET', {}, '?' + new URLSearchParams(query)),
			async () => null,
			(async (req: Request) => {
				expect(new URL(req.url).pathname).toBe('/api/news');
				return Response.json({ title: 'Published', secret: 'private' });
			}) as unknown as typeof fetch
		);
		return response!.json();
	});
	expect(data).toEqual({ news: { title: 'Published' } });
	const source = compose(
		{
			Frame: { source: './Frame.svelte', props: [], slots: ['children'] },
			Heading: { source: './Heading.svelte', props: ['title'] },
			Menu: { source: './Menu.svelte', props: [] },
			Edit: { source: './Edit.svelte', props: [] }
		},
		plan.layout
	);
	const out = mkdtempSync(join(tmpdir(), 'harness-visibility-'));
	try {
		const options = {
			parts: process.cwd(),
			out,
			alias: {},
			virtual: {
				'Welcome.svelte': source,
				'Frame.svelte':
					'<script>let {children}=$props();</script><section>{@render children()}</section>',
				'Heading.svelte': '<script>let {title}=$props();</script><h1>{title}</h1>',
				'Menu.svelte': '<p>Account menu</p>',
				'Edit.svelte': '<button>Edit</button>'
			}
		};
		const bundle = await compilePage('server', {
			...options,
			entry:
				"import Page from './Welcome.svelte';import {render} from 'svelte/server';export const show=vm=>render(Page,{props:{vm}}).body"
		});
		const file = join(out, 'render.cjs');
		writeFileSync(file, bundle.js);
		const { show } = createRequire(import.meta.url)(file);
		const html = (roles: string[] | null) =>
			show({ data, canView: (rule: ViewPermission) => canView(rule, roles) });
		expect(html(null)).toContain('<h1>Published</h1>');
		expect(html(null)).not.toContain('Account menu');
		expect(html(null)).not.toContain('Edit');
		expect(html(['viewer'])).toContain('Account menu');
		expect(html(['viewer'])).not.toContain('Edit');
		expect(html(['editor'])).toContain('Edit');
		expect(html(['owner'])).toContain('Edit');
		await compilePage('client', {
			...options,
			entry: "import Page from './Welcome.svelte'; export {Page};"
		});
	} finally {
		rmSync(out, { recursive: true, force: true });
	}
});

test('a component can bind a named callback to a revision-checked record field', async () => {
	const plan = viewCatalog.parse({
		version: 1,
		pages: {
			tasks: {
				name: 'TasksPage',
				records: { task: { collection: 'tasks', id: 'one', fields: { checked: 'done' } } },
				layout: [
					{
						component: 'Check',
						bind: { checked: { field: 'data.task.checked', event: 'onCheck' } }
					}
				]
			}
		}
	}).pages.tasks!;
	const grants = { queries: [], write: [], records: ['read.tasks.done'] };
	expect(() => checkBindings(plan, grants)).toThrow(/write.tasks.done/);
	grants.records.push('write.tasks.done');
	checkBindings(plan, grants);
	const part = { source: './Check.svelte', props: ['checked', 'onCheck'] };
	const source = compose({ Check: part }, plan.layout);
	expect(source).toContain('checked={vm.data.task.checked}');
	expect(source).toContain('onCheck={vm.actions?.["data.task.checked"]}');
	expect(() => compose({ Check: { ...part, props: ['checked'] } }, plan.layout)).toThrow(/onCheck/);
	expect(() =>
		compose({ Check: part }, [{ ...plan.layout[0]!, props: { onCheck: 'actions.other' } }])
	).toThrow(/Duplicate/);
	const calls: unknown[] = [];
	const run = pageActions('tasks', plan, async (query, body) => {
		calls.push([query, body]);
		return body ? { applied: true } : { revision: 5, data: { done: true } };
	});
	const result = await run('data.task.checked', true, { task: { checked: false, $revision: 4 } });
	const query = { page: 'tasks', collection: 'tasks', id: 'one' };
	expect(calls).toEqual([
		[query, { revision: 4, changes: { done: true } }],
		[query, undefined]
	]);
	expect(result.data?.task).toEqual({ checked: true, $revision: 5 });
});

test('component engine isolates snapshots, checks revisions and calls only a granted factory', async () => {
	const plan = viewCatalog.parse({
		version: 1,
		pages: {
			tasks: {
				name: 'TasksPage',
				records: { task: { collection: 'tasks', id: 'one', fields: { checked: 'done' } } },
				layout: [{ component: 'Check' }]
			}
		}
	}).pages.tasks!;
	const policy = pageAccess(
		{
			version: 1,
			default: 'deny',
			pages: { tasks: { read: [], write: ['testConnection'] } },
			roles: { owner: 'all', reader: { tasks: [] } }
		},
		[],
		{ testConnection: { method: 'POST' } }
	);
	const gateway = pageGateway(
		{ endpoint: '/api/hub-home', platforms: { web: 'all' } },
		{ testConnection: { method: 'POST', path: '/api/check', query: [] } },
		policy
	);
	const calls: unknown[] = [];
	function session(actor: string, role: string, checked: boolean) {
		let data: import('../../../engine/src/lib/development-tooling/pageActions').ViewState = {
			task: { checked, $revision: 4 }
		};
		return componentEngine(() => ({
			page: 'tasks',
			plan,
			data,
			writable: true,
			commit(next) {
				data = next;
			},
			io: async (query, body) => {
				if (query.collection) {
					if (body) {
						calls.push(body);
						return { applied: true };
					}
					return { revision: 5, data: { done: true } };
				}
				const response = await gateway.handle(
					homeRequest('POST', {}, '?' + new URLSearchParams(query), body),
					async () => ({ actor, owner: actor, roles: [role], platform: 'web' }),
					(async (req: Request) => {
						calls.push(await req.json());
						return Response.json({ ok: true });
					}) as unknown as typeof fetch
				);
				if (!response) throw Error('Denied');
				return response.json();
			}
		}));
	}
	const one = session('one', 'owner', false),
		two = session('two', 'reader', false);
	const task = one.use('task', 'one');
	await one.update('task', 'one', { checked: true });
	expect(task.checked).toBe(true);
	expect(two.use('task', 'one').checked).toBe(false);
	await expect(one.update('task', 'two', { checked: true })).rejects.toThrow();
	expect(await one.run('testConnection', { connectionId: 'abc' })).toEqual({ ok: true });
	await expect(two.run('testConnection', { connectionId: 'abc' })).rejects.toThrow(/Denied/);
	await expect(one.run('unknown')).rejects.toThrow();
	expect(calls).toEqual([{ revision: 4, changes: { done: true } }, { connectionId: 'abc' }]);
});
