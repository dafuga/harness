// @harness-uid u_bujokr5ezj
import { generateWebPushKeys } from '../src/services/projects-sessions/tracker-web-push-service/webPushTokens';
import checks from '../designs/hub-checks.json';
import { checkInteractions } from '../packages/engine/src/lib/development-tooling/pictures';
import definitions from '../designs/page-views.json';
import states from '../designs/built-states.json';
import { createServer } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { readdirSync, lstatSync } from 'node:fs';
import {
	testRenderedStates,
	testPageOperations
} from '../packages/engine/src/lib/development-tooling/testing';
import { pageOperations } from '../packages/engine/src/lib/development-tooling/pageAccess';
import { pageOperation } from '../packages/hub/src/routes/api/hub-home/HomeServerFactory.pageData';
import registry from '../designs/page-operations.json';
import rules from '../designs/page-access.json';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { Miniflare } from 'miniflare';
import { chromium } from 'playwright';
import { SESSION_COOKIE } from '../packages/hub/src/utils/accounts-access/authCookies';
import { createD1AuthStore } from '../packages/hub/src/routes/api/[...path]/d1-auth-store-adapter/D1AuthStoreAdapter';
import { SessionRepository } from '../packages/hub/src/repositories/projects-sessions/SessionRepository';
import { authSecrets } from '../packages/hub/src/lib/verification-evidence/server/auth/authSecrets';
import { storeHome } from '../packages/hub/src/routes/api/hub-home/homeStore';
import { memoryBucket, OWNER, OTHER } from '../packages/hub/test/support/trackerOverviewFixture';
async function checkBuiltStates() {
	const root = resolve('packages/hub');
	const modules = new Map();
	const scan = (dir) => {
		for (const file of readdirSync(dir)) {
			const path = resolve(dir, file);
			if (lstatSync(path).isSymbolicLink()) continue;
			if (lstatSync(path).isDirectory()) scan(path);
			else if (file.endsWith('.svelte')) {
				const key = file.slice(0, -7);
				assert(!modules.has(key), 'Duplicate component: ' + key);
				modules.set(key, path);
			}
		}
	};
	scan(root + '/src/built');
	scan(root + '/src/components/shared-primitives');
	for (const key of ['SchedulesCalendar', 'SchedulesJobs'])
		modules.set(key, resolve(root, 'src/components/projects-sessions', key + '.svelte'));
	modules.set(
		'ListRow',
		resolve('packages/reports/src/components/projects-sessions/hub-home/ListRow.svelte')
	);
	const vite = await createServer({
		root,
		configFile: false,
		envFile: false,
		logLevel: 'error',
		plugins: [svelte({ configFile: resolve(root, 'svelte.config.js') })],
		resolve: {
			alias: {
				$reports: resolve('packages/reports/src'),
				$desktop: resolve('packages/desktop/src'),
				$shared: resolve('packages/reports/src/components')
			}
		},
		optimizeDeps: { noDiscovery: true },
		server: { middlewareMode: true, hmr: false, watch: null }
	});
	try {
		// The compiled components and renderer must share one Svelte context.
		const { render } = await vite.ssrLoadModule('svelte/server');
		const { createRawSnippet } = await vite.ssrLoadModule('svelte');
		const callbacks = {
			taskActions: { onOpen: () => {}, onDone: () => {} },
			rowActions: { open: () => {}, buttonTapped: () => {} },
			rowSlots: {
				open: () => {},
				meta: createRawSnippet(() => ({ render: () => '<span class="chip">Due now</span>' })),
				actions: createRawSnippet(() => ({ render: () => '<button type="button">Done</button>' }))
			}
		};
		const factory = root + '/src/lib/factories/SchedulesFactory';
		const { projectSchedules } = await vite.ssrLoadModule(factory + '.ts');
		const { projectSchedulesCalendar } = await vite.ssrLoadModule(factory + '.calendar.ts');
		const { projectSchedulesJobs } = await vite.ssrLoadModule(factory + '.jobs.ts');
		const navigation = { onDayPicked: () => {}, onMonthChanged: () => {} };
		const schedule = {
			ScheduleCalendar: ({ input }) => ({ ...navigation, model: projectSchedules(input) }),
			SchedulesCalendar: ({ input }) => ({
				...navigation,
				view: projectSchedulesCalendar(input),
				open: () => {},
				done: () => {},
				actionable: () => true,
				interactiveJobs: true,
				onJobChoose: () => {}
			}),
			SchedulesJobs: ({ input, interactive }) => ({
				view: projectSchedulesJobs(input),
				interactive,
				onChoose: () => {}
			})
		};
		const report = await testRenderedStates(states, async (key, props, fixture) => {
			assert(modules.has(key), 'Missing component: ' + key);
			const mod = await vite.ssrLoadModule(modules.get(key));
			if (fixture === 'schedule') {
				assert(Object.hasOwn(schedule, key), 'Unregistered schedule view');
				return render(mod.default, { props: schedule[key](props) }).body;
			}
			if (fixture) assert(Object.hasOwn(callbacks, fixture), 'Unregistered fixture');
			return render(mod.default, { props: { ...(props ?? mod.example), ...callbacks[fixture] } })
				.body;
		});
		assert.deepEqual(
			report.results.filter((row) => !row.passed),
			[]
		);
		console.log('Verified', report.total, 'built component and page states');
	} finally {
		await vite.close();
	}
}
await checkBuiltStates();
const root = resolve('packages/hub/.svelte-kit');
const { Server } = await import(root + '/output/server/index.js');
const { manifest } = await import(root + '/cloudflare-tmp/manifest.js');
const server = new Server(manifest);
await server.init({ env: {} });
// Only list metadata is available to the Hub. The test never opens a real relay connection.
function browserDirectory(sessions) {
	const hosts = new Map(
		sessions.map((facts, i) => [(i + 1).toString(16).padStart(40, '0'), facts])
	);
	return {
		idFromName: (id) => id,
		get: (id) => ({
			async fetch(path, init) {
				const { owner, hostId } = JSON.parse(init.body);
				if (owner.id !== OWNER.id) return Response.json([]);
				if (path.endsWith('/directory-list')) return Response.json([...hosts.keys()]);
				if (!path.endsWith('/summary') || id !== hostId || !hosts.has(id))
					return Response.json({ error: 'not-found' }, { status: 404 });
				return Response.json({
					hostId,
					name: 'harness-private-browser',
					online: true,
					accountLinked: true,
					generation: 1,
					registeredAt: '2026-12-25T00:00:00Z',
					devices: [],
					facts: hosts.get(id)
				});
			}
		})
	};
}

const worker = new Miniflare({
	cf: false,
	host: '127.0.0.1',
	workers: [
		{
			config: {
				name: 'ssr',
				compatibilityDate: '2026-10-12',
				manifest: {
					mainModule: 'index.js',
					modules: {
						'index.js': {
							type: 'esm',
							contents: 'export default {fetch(){return new Response("ok")}}'
						}
					}
				},
				env: { DB: { type: 'd1', name: 'ssr' } }
			}
		}
	]
});
let browser;
try {
	const db = await worker.getD1Database('DB', 'ssr');
	const folder = resolve('packages/hub/db/migrations');
	const { readdirSync } = await import('node:fs');
	for (const file of readdirSync(folder)
		.filter((f) => f.endsWith('.sql'))
		.sort()) {
		for (const stmt of readFileSync(resolve(folder, file), 'utf8')
			.replace(/^--.*$/gm, '')
			.split(';')
			.map((x) => x.trim())
			.filter(Boolean))
			await db.prepare(stmt).run();
	}
	const origin = 'https://hub.example';
	const secret = crypto.randomUUID();
	const cache = memoryBucket();
	const env = {
		DB: db,
		HARNESS_RELAY_ORIGIN: 'https://relay.invalid',
		REMOTE_HOSTS: browserDirectory(checks.views.browsers.sessions),
		HARNESS_PUSH_PUBLIC_KEY: generateWebPushKeys().publicKey,
		CACHE: cache,
		HARNESS_GOOGLE_CLIENT_ID: 'test.invalid',
		HARNESS_SESSION_SECRET: secret,
		HARNESS_PUBLIC_ORIGIN: origin,
		HARNESS_ENVIRONMENT: 'local',
		HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID: OWNER.id
	};
	const repository = new SessionRepository({
		store: createD1AuthStore(db).sessions,
		secrets: authSecrets(secret),
		now: () => Date.now()
	});
	const issue = async (actor) =>
		(await repository.issue({ kind: 'browser', actor, resource: 'projects', parentHash: null }))
			.credential;
	const one = await issue(OWNER),
		two = await issue(OTHER);
	const title = 'Private schedule for owner';
	await storeHome(
		cache,
		OWNER.id,
		{
			overview: { status: 'unavailable' },
			agents: [],
			scheduled: [],
			providers: { routines: [], quota: [] },
			plans: [
				{
					id: 'fixture-plan',
					title,
					project: null,
					state: 'draft',
					updatedAt: new Date().toISOString(),
					stage: 'design',
					total: 0,
					done: 0,
					steps: []
				}
			]
		},
		Date.now()
	);
	const request = (path, id, value) =>
		server.respond(
			new Request(origin + path, {
				headers: {
					...(id && { cookie: SESSION_COOKIE + '=' + id }),
					...(value && { origin, 'content-type': 'application/json' })
				},
				...(value && { method: 'POST', body: JSON.stringify(value) })
			}),
			{ platform: { env }, getClientAddress: () => '127.0.0.1' }
		);
	const routes = pageOperations(registry.operations);
	const report = await testPageOperations(
		rules.pages,
		registry.operations,
		{
			public: { signin: ['sessionStatus'] },
			targets: { linked: '/api/remote/hosts?linked=1' }
		},
		async ({ page, operation, method, target, body }, actor, effects) => {
			const params = routes.encode(page, method, target);
			assert.equal(params.get('operation'), operation);
			const req = new Request(origin + '/api/hub-home?' + params, {
				method,
				headers: { origin, 'content-type': 'application/json' },
				body: body || undefined
			});
			const response = await pageOperation(req, {
				sessions: {
					resolve: async () => (actor === 'session' ? { kind: 'browser', actor: OWNER } : null)
				},
				localFetch: async (inner, opts) => {
					const url = new URL(inner.url);
					assert.equal(url.origin, origin);
					effects.request({
						method: inner.method,
						target: url.pathname + url.search,
						body: await inner.text(),
						redirect: opts.redirect
					});
					return Response.json({ ok: true });
				}
			});
			return response?.status ?? null;
		}
	);
	assert.deepEqual(
		report.results.filter((row) => !row.passed),
		[]
	);
	console.log(
		'Verified',
		report.total,
		'page permission and forwarding cases with an isolated transport'
	);
	let renders = 0;
	for (const [page, policy] of Object.entries(rules.pages)) {
		for (const id of [one, two, null, 'expired']) {
			const response = await request('/?page=' + page, id);
			const body = await response.text();
			assert.equal(response.status, 200, page);
			assert.match(response.headers.get('cache-control'), /no-store/);
			assert.equal(
				body.match(/data-page="([^"]+)"/)?.[1],
				id === one || id === two ? page : 'signin',
				page
			);
			assert.equal(body.includes(title), id === one && policy.read.includes('plans'), page);
			renders++;
		}
	}
	console.log('Verified', renders, 'server renders with owner, member, guest and expired sessions');
	const status = await request('/api/hub-home?page=signin&operation=sessionStatus', one);
	assert.equal((await status.json()).actor?.id, OWNER.id);
	const projection = await request('/api/hub-home?page=plans', one);
	const data = await projection.json();
	assert.equal(data.granted, true);
	assert.equal(data.snapshot?.plans?.length, 1);
	for (const [name, policy] of Object.entries(rules.pages)) {
		const path = '/api/hub-home?page=' + name;
		const owner = await (await request(path, one)).json();
		assert.equal(owner.granted, true, name);
		assert.equal(owner.actorId, OWNER.id);
		const fields = policy.read.filter(
			(field) => !['projectSnapshot', 'projectList'].includes(field)
		);
		assert.deepEqual(owner.fields, fields, name);
		for (const field of Object.keys(owner.snapshot ?? {}))
			assert.ok(fields.includes(field), name + ' exposed ' + field);
		for (const id of [two, null]) {
			const other = await (await request(path, id)).json();
			assert.equal(other.granted, false, name);
			assert.equal(other.snapshot, null, name);
		}
	}
	console.log('Verified all page snapshots against owner, second account and guest policies');
	const settings = '/api/hub-home?page=settings&operation=';
	const write = settings + 'changeNotifications';
	const quiet = { enabled: false, start: '23:30', end: '07:15' };
	const saved = await request(write, one, { quiet });
	assert.equal(saved.status, 200, 'Settings write');
	assert.match(saved.headers.get('cache-control'), /no-store/);
	assert.deepEqual((await saved.json()).quiet, quiet);
	for (const [path, id] of [
		[write, two],
		[write, null],
		[write.replace('settings', 'plans'), one]
	]) {
		assert.equal((await request(path, id, { quiet: { ...quiet, enabled: true } })).status, 404);
	}
	assert.deepEqual((await (await request(settings + 'notifications', one)).json()).quiet, quiet);
	const rows = await db
		.prepare('SELECT actor_id,quiet_enabled,quiet_start,quiet_end FROM web_push_settings')
		.all();
	assert.deepEqual(rows.results, [
		{ actor_id: OWNER.id, quiet_enabled: 0, quiet_start: quiet.start, quiet_end: quiet.end }
	]);
	console.log(
		'Verified Settings read and write through the shared endpoint and D1, including wrong page and account'
	);
	browser = await chromium.launch({ headless: true });
	const results = await Promise.all(
		[one, two, null, 'expired'].map(async (id) => {
			const response = await request('/?page=plans', id);
			const body = await response.text();
			assert.equal(response.status, 200);
			assert.match(response.headers.get('cache-control'), /no-store/);
			const context = await browser.newContext({ javaScriptEnabled: false });
			try {
				const page = await context.newPage();
				await page.route('**/*', (route) =>
					route.request().isNavigationRequest()
						? route.fulfill({ status: 200, body, contentType: 'text/html' })
						: route.abort()
				);
				await page.goto(origin + '/?page=plans');
				const visible = await page.locator('body').innerText();
				if (id === one) assert.ok(visible.includes(title), 'Missing owner title');
				else assert.ok(!body.includes(title), 'Data escaped the owner response');
				if (!id || id === 'expired')
					assert.ok(visible.includes('Harness Hub'), 'Missing sign-in view');
				if (id === two)
					assert.ok(!visible.includes('Use the same account'), 'Other user not signed in');
				return response.status;
			} finally {
				await context.close();
			}
		})
	);
	console.log(
		'Verified real session resolution, owner-only plan, second account, expired session and guest without JS',
		results
	);
	const hydrated = await browser.newContext({ serviceWorkers: 'block' });
	try {
		const page = await hydrated.newPage();
		const errors = [];
		page.on('pageerror', (e) => errors.push(e.name));
		page.on('console', (msg) => {
			if (/hydration_mismatch|hydration failed/i.test(msg.text())) errors.push('Hydration warning');
		});
		let checks = 0;
		const posts = [];
		await page.route('**/*', async (route) => {
			const u = new URL(route.request().url());
			if (u.origin !== origin) return route.abort();
			if (u.pathname.startsWith('/_app/'))
				return route.fulfill({ path: root + '/output/client' + u.pathname });
			const post = route.request().method() === 'POST' && u.pathname === '/api/hub-home';
			if (post) posts.push({ target: u.pathname + u.search, body: route.request().postDataJSON() });
			if (route.request().method() !== 'GET' && !post) return route.abort();
			if (u.searchParams.get('operation') === 'sessionStatus') checks++;
			const response = await request(
				u.pathname + u.search,
				one,
				post ? route.request().postDataJSON() : undefined
			);
			return route.fulfill({
				status: response.status,
				contentType: response.headers.get('content-type') || 'text/plain',
				body: Buffer.from(await response.arrayBuffer())
			});
		});
		// SSR has already painted the title. The layout resumes the session only after mount.
		await Promise.all([
			page.waitForResponse(
				(response) =>
					new URL(response.url()).searchParams.get('operation') === 'sessionStatus' &&
					response.ok(),
				{ timeout: 10000 }
			),
			page.goto(origin + '/?page=plans')
		]);
		await page.getByText(title, { exact: true }).first().waitFor({ timeout: 10000 });
		const next = page.locator('nav button[data-page="settings"]:visible').first();
		await next.click({ timeout: 10000 });
		await page.locator('.hs-shell[data-page="settings"]').waitFor({ timeout: 7000 });
		const toggle = page.getByRole('switch', { name: 'Quiet hours', exact: true });
		await toggle.waitFor({ timeout: 7000 });
		assert.equal(await toggle.getAttribute('aria-checked'), 'false');
		const [update] = await Promise.all([
			page.waitForResponse((response) => response.url() === origin + write, { timeout: 7000 }),
			toggle.click({ timeout: 7000 })
		]);
		assert.equal(update.status(), 200);
		assert.equal(
			await db
				.prepare('SELECT quiet_enabled FROM web_push_settings WHERE actor_id=?')
				.bind(OWNER.id)
				.first('quiet_enabled'),
			1
		);
		await page
			.locator('[role="switch"][aria-label="Quiet hours"][aria-checked="true"]')
			.waitFor({ timeout: 7000 });
		assert.ok(checks > 0, 'Client did not resume its session');
		assert.deepEqual(posts, [{ target: write, body: { quiet: { ...quiet, enabled: true } } }]);
		await checkViews(page, origin, request, one, [two, null, 'expired'], posts);
		assert.deepEqual(errors, []);
		console.log('Hydration and interaction passed');
	} finally {
		await hydrated.close();
	}
} finally {
	await browser?.close();
	await worker.dispose();
}

// Exercise the same session refresh as returning to the tab, without waiting for the poll timer.
async function checkDialogAccess(page, origin, key, spec) {
	const { role, name } = spec.openDialog[0].control;
	const row = await page.getByRole(role, { name }).elementHandle();
	const label = await row.textContent();
	// Only the Hub's connector asks this. Without one, the viewer looks like a lost connection.
	await Promise.all([
		page.waitForRequest((request) => new URL(request.url()).pathname === '/api/auth/status'),
		checkInteractions(page, spec.openDialog)
	]);
	const dialog = await page.getByRole('dialog').elementHandle();
	const viewer = await page
		.getByRole('dialog')
		.locator('[data-part="PrivateBrowserViewer"]')
		.elementHandle();
	const url = origin + '/api/hub-home?page=' + key;
	for (const access of spec.dialogAccess) {
		if (access === 0) await page.route(url, (route) => route.abort(), { times: 1 });
		else if (typeof access === 'number')
			await page.route(url, (route) => route.fulfill({ status: access }), { times: 1 });
		else if (access === 'denied')
			await page.route(url, (route) => route.fulfill({ json: { granted: false } }), { times: 1 });
		else assert.equal(access, 'granted');
		await page.clock.setFixedTime((await page.evaluate(() => Date.now())) + 60000);
		const [request] = await Promise.all([
			page.waitForEvent(access === 0 ? 'requestfailed' : 'requestfinished', {
				predicate: (request) => request.url() === url
			}),
			page.evaluate(() => window.dispatchEvent(new Event('focus')))
		]);
		assert.equal(
			(await request.response())?.status() ?? 0,
			typeof access === 'number' ? access : 200
		);
		if (access === 'denied') {
			await page.getByRole('dialog').waitFor({ state: 'detached' });
			assert.equal(await viewer.evaluate((node) => node.isConnected), false);
			assert.equal(await row.evaluate((node) => node.isConnected), false);
		} else {
			await page.evaluate(
				() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
			);
			assert.equal(
				await dialog.evaluate(
					(node, child) => node.isConnected && node.open && node.contains(child),
					viewer
				),
				true
			);
			assert.equal(await row.evaluate((node) => node.isConnected && node.textContent), label);
			await checkInteractions(page, spec.openDialog.slice(1));
		}
	}
}

async function checkViews(page, origin, request, actor, denied, posts) {
	assert.deepEqual(Object.keys(checks.views).sort(), Object.keys(definitions.pages).sort());
	for (const [key, spec] of Object.entries(checks.views)) {
		const path = '/?page=' + key;
		const response = await request(path, actor);
		const html = await response.text();
		assert.match(response.headers.get('cache-control'), /no-store/);
		assert.ok(
			html.replace(/<script[\s\S]*?<\/script>/g, '').includes(spec.rendered),
			'Missing SSR control'
		);
		for (const id of denied) {
			const body = await (await request(path, id)).text();
			assert.ok(
				!body.includes(spec.rendered) && spec.private.every((text) => !body.includes(text)),
				'Denied page data'
			);
		}
		await page.goto(origin + path);
		const view = page.locator('main[data-page="' + key + '"]');
		const ready = () => view.and(page.locator('[aria-busy="false"]')).waitFor({ timeout: 7000 });
		page.setDefaultTimeout(7000);
		await ready();
		const before = posts.length;
		try {
			await checkInteractions(page, spec.steps);
			await ready();
		} catch (cause) {
			console.error(
				'Generated page controls',
				key,
				await view
					.getByRole('switch')
					.evaluateAll((nodes) =>
						nodes.map((node) => [
							node.getAttribute('aria-label'),
							node.getAttribute('aria-checked'),
							node.disabled
						])
					)
			);
			throw cause;
		}
		assert.deepEqual(
			posts.slice(before),
			spec.requests.map(({ query, body }) => ({
				target: '/api/hub-home?' + new URLSearchParams({ page: key, ...query }),
				body
			}))
		);
		for (const [viewport, size] of Object.entries(JSON.parse(process.argv[3]))) {
			const screen = spec.viewports?.[viewport] ?? size;
			await page.setViewportSize(screen);
			if (spec.fromHome) {
				// A click before the page's scripts run is lost.
				await page.goto(origin, { waitUntil: 'networkidle' });
				const tabs = page.getByRole('navigation', { name: 'Main tabs' });
				if (await tabs.isVisible()) await tabs.getByText('More', { exact: true }).click();
				await checkInteractions(page, spec.fromHome);
				await ready();
			}
			await page.evaluate(async () => {
				await document.fonts.ready;
				await Promise.all([...document.images].filter((i) => i.offsetWidth).map((i) => i.decode()));
				await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
			});
			assert.equal(await view.evaluate((el) => el.scrollWidth <= el.clientWidth), true);
			await page.screenshot({
				path: resolve(process.argv[2], key + '-' + viewport + '.png'),
				animations: 'disabled'
			});
			if (spec.openDialog) {
				await checkInteractions(page, spec.openDialog);
				const dialog = page.getByRole('dialog');
				const inset = spec.dialogInsets[viewport];
				assert.deepEqual(await dialog.boundingBox(), {
					x: inset,
					y: inset,
					width: screen.width - 2 * inset,
					height: screen.height - 2 * inset
				});
				await page.screenshot({
					path: resolve(process.argv[2], key + '-dialog-' + viewport + '.png'),
					animations: 'disabled'
				});
				await checkInteractions(page, spec.closeDialog);
				await dialog.waitFor({ state: 'hidden' });
				assert.equal(posts.length, before);
			}
		}
		if (spec.fromHome) await page.goto(origin + path);
		await page.reload();
		await ready();
		if (spec.afterReload) await checkInteractions(page, spec.afterReload);
		if (spec.dialogAccess) await checkDialogAccess(page, origin, key, spec);
		console.log(
			'Verified JSON page SSR, denial, local and persisted actions, reload and pictures',
			key
		);
	}
}
