import { expect, test } from 'vitest';
import { serveHubHome } from '../../src/routes/api/hub-home/homePolicy';
import { OTHER, overviewFixture } from '../support/trackerOverviewFixture';
import { homeRequest, sheets } from '../support/hubHomeFixture';

async function createRecordsEndpoint(db: D1Database, seen: string[]) {
	const { d1Records, recordEndpoint } =
		await import('../../../engine/src/lib/development-tooling/recordEvents');
	const { pageAccess } = await import('../../../engine/src/lib/development-tooling/pageAccess');
	const fields = [{ collection: 'tasks', field: 'status', read: 'owner', write: 'owner' }];
	const triggers = ['added', 'changed', 'deleted'].map((event) => ({
		collection: 'tasks',
		field: 'status',
		event,
		factory: 'TaskStatusFactory'
	}));
	const database = d1Records(
		db,
		{ version: 1, fields, triggers },
		{ TaskStatusFactory: (event) => void seen.push(event.event) }
	);
	await database.migrate();
	const grants = ['read.tasks.status', 'write.tasks.status'];
	const policy = pageAccess(
		{
			version: 1,
			default: 'deny',
			pages: { tasks: { read: [], write: [], records: grants } },
			roles: { owner: 'all', signedIn: { tasks: [grants[0]] } }
		},
		[],
		{},
		fields
	);
	return recordEndpoint(database, policy);
}

test('the shared endpoint scopes D1 fields and fires the planned factory after a committed change', async () => {
	const fixture = overviewFixture();
	const cookie = await fixture.browser();
	const other = await fixture.browser(OTHER);
	const { db, close } = await sheets('');
	try {
		const seen: string[] = [];
		const deps = { ...fixture.homeDeps(), db, records: await createRecordsEndpoint(db, seen) };
		const query = '?page=tasks&collection=tasks&id=demo';
		const post = (body: unknown, who = cookie, path = query) =>
			serveHubHome(homeRequest('POST', { cookie: who }, path, body), deps);
		const get = (who: string) => serveHubHome(homeRequest('GET', { cookie: who }, query), deps);
		const add = { revision: null, changes: { status: 'ready' } };
		expect((await post(add, other)).status).toBe(404);
		expect((await post(add, other, query + '&role=owner')).status).toBe(404);
		expect((await post({ ...add, roles: ['owner'] }, other)).status).toBe(404);
		expect((await post(add, cookie, query + '&actorId=any')).status).toBe(404);
		expect((await post(add, cookie, query.replace('page=tasks', 'page=home'))).status).toBe(404);
		expect((await post({ ...add, changes: { secret: true } })).status).toBe(404);
		expect((await post(add)).status).toBe(200);
		expect((await post(add)).status).toBe(409);
		expect(await (await get(cookie)).json()).toEqual({ revision: 0, data: { status: 'ready' } });
		const otherRead = await get(other);
		expect(otherRead.status).toBe(200);
		expect(await otherRead.json()).toEqual({ revision: null, data: {} });
		expect(await (await get(cookie)).json()).toEqual({ revision: 0, data: { status: 'ready' } });
		expect((await post({ revision: 0, changes: { status: 'done' } })).status).toBe(200);
		expect((await post({ revision: 1, changes: {}, unset: ['status'] })).status).toBe(200);
		expect(seen).toEqual(['added', 'changed', 'deleted']);
	} finally {
		await close();
	}
});

test('the scheduled Hub worker retries rejected notices without blocking another account', async () => {
	const { hubRecords, recordWorker } =
		await import('../../src/lib/projects-sessions/SyncServerFactory.recordDelivery');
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

test('the owner can grant and revoke view access to one account without delegating permissions', async () => {
	const { pageAccess, pageGateway } =
		await import('../../../engine/src/lib/development-tooling/pageAccess');
	const { pageActions, viewCatalog, checkBindings, renderViewData, canView } =
		await import('../../../engine/src/lib/development-tooling/pageActions');
	const { d1Driver, d1Records, pageShares } =
		await import('../../../engine/src/lib/development-tooling/recordEvents');
	const { db, close } = await sheets('');
	try {
		await d1Records(db, { version: 1, fields: [], triggers: [] }, {}).migrate();
		const store = pageShares(d1Driver(db), 'one', 'owner-id');
		const rule = { read: [], queries: ['summary', 'details'], write: ['modify'] };
		const ops = {
			summary: { method: 'GET', path: '/api/summary', query: ['filter'] },
			details: { method: 'GET', path: '/api/details', query: [] },
			modify: { method: 'POST', path: '/api/modify', query: [] }
		};
		const plan = viewCatalog.parse({
			version: 1,
			pages: {
				report: {
					name: 'ReportPage',
					permission: ['owner'],
					sharing: 'view',
					layout: [{ component: 'Report' }, { component: 'ShareControl', permission: ['owner'] }],
					queries: { list: { operation: 'summary', select: { title: 'title' } } },
					actions: {
						share: { share: 'grant', recipient: 'event.account' },
						remove: { share: 'revoke', recipient: 'event.account' }
					}
				}
			}
		}).pages.report!;
		checkBindings(plan, rule);
		expect(() => checkBindings({ ...plan, sharing: undefined } as typeof plan, rule)).toThrow();
		const access = pageAccess(
			{
				version: 1,
				default: 'deny',
				pages: { report: rule, other: rule },
				roles: { owner: 'all', member: 'all', restricted: { report: [] } }
			},
			[],
			ops,
			[],
			{ report: plan, other: plan }
		);
		const gateway = pageGateway(
			{ endpoint: '/api/hub-home', platforms: { web: 'all', restricted: [] } },
			ops,
			access
		);
		const user = (actor: string, role = 'member') => ({
			actor,
			owner: actor,
			roles: [role],
			platform: 'web'
		});
		const owner = user('owner-id', 'owner'),
			guest = user('named-user'),
			stranger = user('other-user');
		const sent: string[] = [];
		const forward = (async (req: Request) => {
			sent.push(new URL(req.url).pathname);
			return Response.json({ title: 'Current' });
		}) as unknown as typeof fetch;
		const call = (who: typeof guest | null, operation: string, body?: object, suffix = '') =>
			gateway.handle(
				homeRequest(
					body ? 'POST' : 'GET',
					{},
					'?page=report&operation=' + operation + suffix,
					body
				),
				async () => who,
				forward,
				store
			);
		const action = pageActions('report', plan, async (query, body) => {
			const response = await call(owner, query.operation!, body);
			expect(response?.headers.get('cache-control')).toBe('private, no-store');
			return response!.json();
		});
		const add = { recipient: guest.actor, action: 'grant' };
		expect(await call(guest, 'summary')).toBeNull();
		expect(await call(null, 'sharePage', add)).toBeNull();
		expect(await call(guest, 'sharePage', add)).toBeNull();
		expect(await call({ ...owner, platform: 'restricted' }, 'sharePage', add)).toBeNull();
		expect(await call(owner, 'sharePage', { ...add, role: 'owner' })).toBeNull();
		expect(await call(owner, 'sharePage', add, '&owner=wrong')).toBeNull();
		const cross = homeRequest('POST', {}, '?page=report&operation=sharePage', add);
		cross.headers.set('origin', 'https://other.invalid');
		expect(await gateway.handle(cross, async () => owner, forward, store)).toBeNull();
		expect(await access.sharedWith('report', guest, store)).toBe(false);
		for (let i = 0; i < 2; i++) await action('share', { account: guest.actor, role: 'owner' }, {});
		const shared = await access.sharedWith('report', guest, store);
		expect(shared).toBe(true);
		expect(await access.sharedWith('report', stranger, store)).toBe(false);
		expect(await access.sharedWith('other', guest, store)).toBe(false);
		expect(
			await access.sharedWith('report', guest, pageShares(d1Driver(db), 'two', owner.actor))
		).toBe(false);
		expect(
			await access.sharedWith('report', guest, pageShares(d1Driver(db), 'one', 'new-owner'))
		).toBe(false);
		expect(await call(null, 'summary')).toBeNull();
		expect(await call(stranger, 'summary')).toBeNull();
		expect(await call(user(guest.actor, 'restricted'), 'summary')).toBeNull();
		expect(await call(guest, 'summary', undefined, '&q.filter=extra')).toBeNull();
		expect(await call(guest, 'details')).toBeNull();
		expect(await call(guest, 'modify', {})).toBeNull();
		expect(await call(guest, 'sharePage', { ...add, recipient: stranger.actor })).toBeNull();
		expect(canView(plan.layout[1]!.permission, guest.roles)).toBe(false);
		expect(sent).toEqual([]);
		const view = await renderViewData(
			'report',
			plan,
			guest.roles,
			false,
			[],
			async (query) => (await call(guest, query.operation!))!.json(),
			shared
		);
		expect(view).toEqual({ list: { title: 'Current' } });
		for (let i = 0; i < 2; i++) await action('remove', { account: guest.actor }, {});
		expect(await access.sharedWith('report', guest, store)).toBe(false);
		expect(await call(guest, 'summary')).toBeNull();
		expect(sent).toEqual(['/api/summary']);
	} finally {
		await close();
	}
});
