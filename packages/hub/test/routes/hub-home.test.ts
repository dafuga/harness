import { deliverHomeChat } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/homeTrackerChat';
import { createWorkTask } from '../support/liveTracker';
import { expect, test } from 'vitest';
import type { HomeChatInput } from '../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';
import { serveHubHome } from '../../src/routes/api/hub-home/homePolicy';
import { OTHER, OWNER, overviewFixture } from '../support/trackerOverviewFixture';
import { agent, homeRequest, id, message, payload, plan, sheets } from '../support/hubHomeFixture';

test('the browser owner queues one scoped message, only native claims it, and a receipt is private', async () => {
	const { db, close } = await sheets();
	try {
		const fixture = overviewFixture();
		const serve = (request: Request) => serveHubHome(request, { ...fixture.homeDeps(), db });
		const cookie = await fixture.browser();
		const bearer = await fixture.native();
		const other = await fixture.browser(OTHER);
		const scoped = await fixture.native(OWNER, 'project:synthetic');
		expect((await serve(homeRequest('PUT', { cookie }, '', payload))).status).toBe(404);
		expect((await serve(homeRequest('PUT', { bearer: scoped }, '', payload))).status).toBe(404);
		const published = { ...payload, plans: [plan] };
		const first = await serve(homeRequest('PUT', { bearer }, '', published));
		expect(await first.json()).toEqual({ messages: [] });
		expect(await (await serve(homeRequest('GET', { cookie }))).json()).toMatchObject({
			granted: true,
			actorId: OWNER.id,
			snapshot: { plans: [plan] }
		});
		const scopedPage = async (suffix: string, account = cookie) =>
			(await (
				await serve(
					new Request(homeRequest('GET', { cookie: account }).url + suffix, {
						headers: homeRequest('GET', { cookie: account }).headers
					})
				)
			).json()) as Record<string, unknown>;
		const plans = await scopedPage('?page=plans');
		expect(plans).toMatchObject({
			granted: true,
			page: 'plans',
			fields: ['plans', 'agents', 'liveOverview'],
			snapshot: { plans: [plan] }
		});
		expect(plans.snapshot).not.toHaveProperty('providers');
		const settings = await scopedPage('?page=settings');
		expect(settings.snapshot).not.toHaveProperty('plans');
		expect(await scopedPage('?page=plans', other)).toEqual({ granted: false, snapshot: null });
		expect(await scopedPage('?page=unknown')).toEqual({ granted: false, snapshot: null });
		for (const suffix of [
			'?page=plans&actor=owner',
			'?page=plans&page=settings',
			'?page=plans&fields=providers'
		]) {
			expect(await scopedPage(suffix)).toEqual({ error: 'not-found' });
		}
		const denied = await serve(homeRequest('GET', { cookie: other }));
		expect(await denied.json()).toEqual({ granted: false, snapshot: null });
		expect(denied.headers.get('cache-control')).toBe('private, no-store');
		await checkTaskRefusal(serve, cookie, other);
		const stale = await serve(
			homeRequest('POST', { cookie }, '/chat', { ...message, question: 'An earlier question' })
		);
		expect(await stale.json()).toEqual({ id, status: 'refused' });
		expect((await serve(homeRequest('POST', { cookie: other }, '/chat', message))).status).toBe(
			404
		);
		const crossed = homeRequest('POST', { cookie }, '/chat', message);
		crossed.headers.set('origin', 'https://other.example.invalid');
		expect((await serve(crossed)).status).toBe(404);
		expect((await serve(homeRequest('POST', { cookie }, '/chat', message))).status).toBe(202);
		expect((await serve(homeRequest('POST', { cookie }, '/chat', message))).status).toBe(202);
		const claims = await Promise.all(
			[0, 1].map(async () => {
				const result = await serve(homeRequest('PUT', { bearer }, '', payload));
				return ((await result.json()) as { messages: HomeChatInput[] }).messages;
			})
		);
		expect(claims.flat()).toEqual([message]);
		expect(
			(await serve(homeRequest('PUT', { bearer }, '/chat', { id, status: 'sent' }))).status
		).toBe(200);
		const browser = await serve(homeRequest('GET', { cookie }, `/chat?id=${id}`));
		expect(await browser.json()).toEqual({ id, status: 'sent' });
		expect((await serve(homeRequest('GET', { cookie: other }, `/chat?id=${id}`))).status).toBe(404);
	} finally {
		await close();
	}
});

async function checkTaskRefusal(
	serve: (request: Request) => Promise<Response>,
	cookie: string,
	other: string
) {
	const task = createWorkTask();
	const legacy = {
		...task,
		project: undefined,
		itemId: 'cos',
		kind: 'message' as const,
		text: 'Add task: Check build'
	};
	expect((await serve(homeRequest('POST', { cookie }, '/chat', legacy))).status).toBe(400);
	const delivered = await deliverHomeChat(legacy, { agents: [] }, (async () =>
		Response.json({ id: 'unexpected-chat' })) as typeof fetch);
	expect(delivered.status).toBe('refused');
	const create = await serve(homeRequest('POST', { cookie }, '/chat', task));
	expect(await create.json()).toEqual({ id: task.id, status: 'refused' });
	expect((await serve(homeRequest('POST', { cookie: other }, '/chat', task))).status).toBe(404);
}

test('an owner-disabled route is neutral and never stores or reads a projection', async () => {
	const fixture = overviewFixture({ owner: null });
	const cookie = await fixture.browser();
	const response = await serveHubHome(homeRequest('GET', { cookie }), fixture.homeDeps());
	expect(await response.json()).toEqual({ granted: false, snapshot: null });
	expect(fixture.bucket.objects.size).toBe(0);
});

test('a tapped option must name a real option of the open ask, and a confirm ask must be confirmed', async () => {
	const { db, close } = await sheets();
	try {
		const fixture = overviewFixture();
		const serve = (request: Request) => serveHubHome(request, { ...fixture.homeDeps(), db });
		const cookie = await fixture.browser();
		const bearer = await fixture.native();
		const options = [
			{ label: 'Ship it', effect: 'Merges the change.', recommended: true },
			{ label: 'Wait', effect: 'Holds until tomorrow.' }
		];
		const asked = { ...agent, options, confirm: 'deploy' };
		const published = {
			...payload,
			agents: [{ ...asked, itemId: 'a-different-item' }],
			openAsks: [
				{
					itemId: asked.itemId,
					agentId: asked.id,
					agentName: asked.name,
					title: asked.task,
					question: asked.question,
					options,
					confirm: asked.confirm,
					since: asked.since
				}
			]
		};
		const sent = await serve(homeRequest('PUT', { bearer }, '', published));
		expect(sent.status).toBe(200);
		const tap = { ...message, text: 'Ship it', option: 1 };
		const refuse = async (body: unknown) => {
			const response = await serve(homeRequest('POST', { cookie }, '/chat', body));
			expect(await response.json()).toEqual({ id, status: 'refused' });
		};
		await refuse(tap);
		await refuse({ ...tap, confirmed: true, text: 'Something else' });
		await refuse({ ...tap, confirmed: true, option: 3, text: 'Ship it' });
		await refuse({ ...tap, confirmed: true, question: 'The previous flag' });
		const confirmed = { ...tap, confirmed: true };
		expect((await serve(homeRequest('POST', { cookie }, '/chat', confirmed))).status).toBe(202);
		const claimed = await serve(homeRequest('PUT', { bearer }, '', published));
		expect(((await claimed.json()) as { messages: HomeChatInput[] }).messages).toEqual([confirmed]);
		const invalid = { ...message, kind: 'note', question: null, option: 1 };
		expect((await serve(homeRequest('POST', { cookie }, '/chat', invalid))).status).toBe(400);
	} finally {
		await close();
	}
});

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
	expect((await invoke(query)).headers.get('cache-control')).toBe('private, no-store');
	expect(
		(await invoke('page=app&operation=comments&arg.project=harness&q.version=abc&q.page=home'))
			.status
	).toBe(200);
	expect((await invoke('page=settings&operation=changeNotifications', 'POST')).status).toBe(200);
	expect(calls).toEqual([
		{ path: '/api/auth/status', method: 'GET', body: '' },
		{ path: '/api/account/devices', method: 'GET', body: '' },
		{ path: '/api/projects/harness/comments?version=abc&page=home', method: 'GET', body: '' },
		{ path: '/api/push', method: 'POST', body: '{"quiet":true}' }
	]);
});

test('the shared endpoint scopes D1 fields and fires the planned factory after a committed change', async () => {
	const { d1Records, recordEndpoint } = await import('../../../engine/src/lib/development-tooling/recordEvents');
	const { pageAccess } = await import('../../../engine/src/lib/development-tooling/pageAccess');
	const fixture = overviewFixture();
	const cookie = await fixture.browser();
	const other = await fixture.browser(OTHER);
	const { db, close } = await sheets('');
	try {
		const fields = [{ collection: 'tasks', field: 'status', read: 'owner', write: 'owner' }];
		const triggers = ['added', 'changed', 'deleted'].map((event) => ({
			collection: 'tasks',
			field: 'status',
			event,
			factory: 'TaskStatusFactory'
		}));
		const seen: string[] = [];
		const database = d1Records(
			db,
			{ version: 1, fields, triggers },
			{
				TaskStatusFactory(event) {
					seen.push(event.event);
				}
			}
		);
		await database.migrate();
		const grants = ['read.tasks.status', 'write.tasks.status'];
		const policy = pageAccess(
			{
				version: 1,
				default: 'deny',
				pages: { tasks: { read: [], write: [], records: grants } },
				users: { [OTHER.id]: { tasks: [grants[0]] } }
			},
			[],
			{},
			fields
		);
		const deps = { ...fixture.homeDeps(), db, records: recordEndpoint(database, policy) };
		const query = '?page=tasks&collection=tasks&id=demo';
		const post = (body: unknown, who = cookie, path = query) =>
			serveHubHome(homeRequest('POST', { cookie: who }, path, body), deps);
		const get = (who: string) => serveHubHome(homeRequest('GET', { cookie: who }, query), deps);
		const add = { revision: null, changes: { status: 'ready' } };
		expect((await post(add, other)).status).toBe(404);
		expect((await post(add, cookie, query + '&actorId=any')).status).toBe(404);
		expect((await post(add, cookie, query.replace('page=tasks', 'page=home'))).status).toBe(404);
		expect((await post({ ...add, changes: { secret: true } })).status).toBe(404);
		expect((await post(add)).status).toBe(200);
		expect((await post(add)).status).toBe(409);
		expect(await (await get(cookie)).json()).toEqual({ revision: 0, data: { status: 'ready' } });
		expect((await get(other)).status).toBe(404);
		expect((await post({ revision: 0, changes: { status: 'done' } })).status).toBe(200);
		expect((await post({ revision: 1, changes: {}, unset: ['status'] })).status).toBe(200);
		expect(seen).toEqual(['added', 'changed', 'deleted']);
	} finally {
		await close();
	}
});

test('the scheduled Hub worker retries rejected notices without blocking another account', async () => {
	const { hubRecords, recordWorker } = await import('../../src/lib/factories/recordDelivery');
	const { db, close } = await sheets('');
	try {
		const field = { collection: 'tasks', field: 'status' };
		const plan = {
			version: 1,
			fields: [{ ...field, read: 'owner', write: 'owner' }],
			triggers: [{ ...field, event: 'added', factory: 'HomeServerFactory' }]
		};
		const notices: string[] = [];
		let offline = true;
		const accounts = {
			idFromName: (name: string) => name,
			get: (name: string) => ({
				async fetch(url: string, init: RequestInit) {
					expect(url).toBe('https://sync.internal/changed');
					expect(init.body).toBe(JSON.stringify({ topic: 'home' }));
					notices.push(name);
					return new Response(null, { status: offline && name === 'ada/user' ? 503 : 204 });
				}
			})
		} as unknown as DurableObjectNamespace;
		const records = hubRecords(db, accounts, plan);
		const worker = recordWorker(plan);
		const tick = () => worker.scheduled({}, { DB: db, ACCOUNT_SYNC: accounts });
		await records.migrate();
		await expect(records.create('tasks/ada%2Fuser/1', { status: 'ready' })).rejects.toThrow(
			'delivery pending'
		);
		expect((await records.read('tasks/ada%2Fuser/1'))?.revision).toBe(0);
		await db
			.prepare('INSERT INTO spike_records (id,revision,payload) VALUES (?,0,?)')
			.bind('tasks/bob/1', JSON.stringify({ status: 'ready' }))
			.run();
		await tick();
		expect(notices).toEqual(['ada/user', 'bob']);
		offline = false;
		await db.prepare('UPDATE harness_record_events SET expires=0').run();
		await tick();
		await tick();
		expect(notices).toEqual(['ada/user', 'bob', 'ada/user']);
	} finally {
		await close();
	}
});
