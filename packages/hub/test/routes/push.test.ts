import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { TrackerWebPushService } from '../../../../src/services/projects-sessions/TrackerWebPushService';
import {
	generateWebPushKeys,
	hubSenderAuthorization,
	vapidAuthorization
} from '../../../../src/services/projects-sessions/tracker-web-push-service/webPushTokens';
import { webPushBrowser } from '../../../../test/support/webPushBrowser';
import { componentEngine } from '@harness/engine/components';
import rules from '../../../../designs/page-access.json';
import {
	checkBindings,
	loadView,
	pageActions,
	type PageIO
} from '../../../engine/src/lib/development-tooling/pageActions';
import { views } from '../../src/components/projects-sessions/HubRootPage.views';
import { serveHubHome } from '../../src/routes/api/hub-home/homePolicy';
import { homeRequest } from '../support/hubHomeFixture';
import { ORIGIN } from '../support/authFixture';
import { mac, pushHub } from '../support/pushFixture';
import { NOW, OTHER } from '../support/trackerOverviewFixture';

test('only the owner’s own browser reads or changes notification settings', async () => {
	const hub = await pushHub();
	try {
		const owner = await hub.sessions.browser();
		const other = await hub.sessions.browser(OTHER);
		const { target } = webPushBrowser(mac);
		const first = await (await hub.serve(hub.browser('GET', '', owner))).json();
		expect(first).toEqual({
			available: true,
			publicKey: hub.keys.publicKey,
			quiet: { enabled: true, start: '22:00', end: '08:00' },
			browsers: []
		});
		expect(await (await hub.serve(hub.browser('GET', '', other))).json()).toEqual({
			available: false
		});
		expect(await (await hub.serve(hub.browser('GET', '', owner), null)).json()).toEqual({
			available: false
		});
		expect(
			(await hub.serve(hub.browser('POST', '/subscription', other, { body: target }))).status
		).toBe(404);
		const crossSite = hub.browser('POST', '/subscription', owner, {
			body: target,
			origin: 'https://evil.test'
		});
		expect((await hub.serve(crossSite)).status).toBe(404);
		const bearer = await hub.sessions.native();
		const native = new Request(`${ORIGIN}/api/push/subscription`, {
			method: 'POST',
			headers: { authorization: `Bearer ${bearer}` },
			body: JSON.stringify(target)
		});
		expect((await hub.serve(native)).status).toBe(404);
		const saved = await hub.serve(hub.browser('POST', '/subscription', owner, { body: target }));
		const text = await saved.text();
		expect(JSON.parse(text).browsers).toHaveLength(1);
		expect(text).not.toContain(mac);
		expect(text).not.toContain(target.keys.auth);
		await hub.serve(hub.browser('POST', '/subscription', owner, { body: target }));
		const removed = await hub.serve(
			hub.browser('DELETE', '/subscription', owner, { body: { endpoint: mac } })
		);
		expect(((await removed.json()) as { browsers: unknown[] }).browsers).toEqual([]);
	} finally {
		await hub.close();
	}
});

test('stores only known push services and valid quiet hours', async () => {
	const hub = await pushHub();
	try {
		const owner = await hub.sessions.browser();
		const { target } = webPushBrowser(mac);
		for (const bad of [
			{ ...target, endpoint: 'https://attacker.test/collect' },
			{ ...target, endpoint: 'http://fcm.googleapis.com/x' },
			{ ...target, keys: { ...target.keys, auth: 'short' } }
		])
			expect(
				(await hub.serve(hub.browser('POST', '/subscription', owner, { body: bad }))).status
			).toBe(400);
		const quiet = (value: unknown) =>
			hub.serve(hub.browser('POST', '', owner, { body: { quiet: value } }));
		expect((await quiet({ enabled: true, start: '25:00', end: '08:00' })).status).toBe(400);
		const changed = await quiet({ enabled: false, start: '23:30', end: '07:15' });
		expect(((await changed.json()) as { quiet: unknown }).quiet).toEqual({
			enabled: false,
			start: '23:30',
			end: '07:15'
		});
		for (let index = 0; index < 23; index++) {
			hub.advance(1);
			const endpoint = `${mac}-${index}`;
			await hub.serve(
				hub.browser('POST', '/subscription', owner, { body: { ...target, endpoint } })
			);
		}
		const read = await (await hub.serve(hub.browser('GET', '', owner))).json();
		expect((read as { browsers: unknown[] }).browsers).toHaveLength(20);
	} finally {
		await hub.close();
	}
});

test('the sender path takes only a fresh signature of the configured key', async () => {
	const hub = await pushHub();
	try {
		const owner = await hub.sessions.browser();
		const status = async (authorization: string) =>
			(await hub.serve(hub.sender(authorization))).status;
		expect(await status(hubSenderAuthorization(hub.config, NOW))).toBe(200);
		expect(await status(hubSenderAuthorization(hub.config, NOW - 10 * 60_000))).toBe(401);
		expect(await status(hubSenderAuthorization(hub.config, NOW + 10 * 60_000))).toBe(401);
		// A computer's clock is never exactly the Hub's: half a minute either way is accepted.
		for (const drift of [-30_000, 30_000])
			expect(await status(hubSenderAuthorization(hub.config, NOW + drift)), `${drift}`).toBe(200);
		const stranger = { ...hub.config, ...generateWebPushKeys() };
		expect(await status(hubSenderAuthorization(stranger, NOW))).toBe(401);
		const elsewhere = { ...hub.config, hubOrigin: 'https://other.example.test' };
		expect(await status(hubSenderAuthorization(elsewhere, NOW))).toBe(401);
		// The token a push service receives must not open the Hub, even for the Hub's own origin.
		const vapid = vapidAuthorization(hub.config, ORIGIN + '/x', NOW);
		const token = /t=([^,]+)/.exec(vapid)![1];
		expect(await status(`Bearer ${token}`)).toBe(401);
		expect(await status(`Bearer ${owner}`)).toBe(401);
		expect(await status('')).toBe(401);
		const unset = hub.sender(hubSenderAuthorization(hub.config, NOW));
		expect((await hub.serve(unset, null)).status).toBe(404);
	} finally {
		await hub.close();
	}
});

test('the Tracker sender reaches a subscribed browser through the real Hub routes', async () => {
	const hub = await pushHub();
	const folder = mkdtempSync(join(tmpdir(), 'hub-web-push-'));
	try {
		const owner = await hub.sessions.browser();
		const device = webPushBrowser(mac);
		const gone = webPushBrowser(`${mac}-removed`);
		for (const { target } of [device, gone])
			await hub.serve(hub.browser('POST', '/subscription', owner, { body: target }));
		const file = join(folder, 'web-push.json');
		writeFileSync(file, JSON.stringify(hub.config), { mode: 0o600 });
		chmodSync(file, 0o600);
		const shown: unknown[] = [];
		const sender = new TrackerWebPushService({
			database: join(folder, 'tracker.db'),
			now: hub.clock,
			asks: () => [{ itemId: 'item-1', project: 'harbor', question: 'Ship it?' }],
			async fetch(url, init) {
				if (url.startsWith(ORIGIN)) return hub.serve(new Request(url, init));
				if (url !== mac) return new Response(null, { status: 410 });
				shown.push(device.open(Buffer.from(init.body as Uint8Array)));
				return new Response(null, { status: 201 });
			}
		});
		const quiet = { enabled: true, start: '07:30', end: '08:01' };
		expect((await hub.serve(hub.browser('POST', '', owner, { body: { quiet } }))).status).toBe(200);
		await sender.tick();
		expect(shown).toEqual([]);
		hub.advance(60_000);
		await sender.tick();
		await sender.tick();
		expect(shown).toEqual([{ title: 'harbor needs you', body: 'Ship it?', needs: 'item-1' }]);
		const after = (await (await hub.serve(hub.browser('GET', '', owner))).json()) as {
			browsers: { deliveredAt: number | null }[];
		};
		expect(after.browsers).toEqual([{ id: expect.any(String), deliveredAt: hub.clock() }]);
		const stored = await hub.db.prepare('SELECT * FROM web_push_subscriptions').all();
		expect(JSON.stringify(stored.results)).not.toContain('Ship it?');
	} finally {
		rmSync(folder, { recursive: true, force: true });
		await hub.close();
	}
});

test('Quiet Hours binds one field and preserves a schedule edited on another device', async () => {
	const hub = await pushHub();
	try {
		const owner = await hub.sessions.browser();
		const other = await hub.sessions.browser(OTHER);
		const plan = views.pages.quiethours!;
		expect(plan.actions).toEqual({});
		checkBindings(plan, rules.pages.quiethours);
		expect(() => checkBindings(plan, { ...rules.pages.quiethours, writeFields: {} })).toThrow(
			/grant/
		);
		const posts: object[] = [];
		let forwards = 0;
		const request = (query: Record<string, string>, body?: object, cookie = owner) =>
			serveHubHome(
				homeRequest(body ? 'POST' : 'GET', { cookie }, '?' + new URLSearchParams(query), body),
				{
					...hub.sessions.homeDeps(),
					db: hub.db,
					localFetch: ((input: Request) => {
						forwards++;
						return hub.serve(input);
					}) as unknown as typeof fetch
				}
			);
		const io: PageIO = async (query, body) => {
			if (body) posts.push(body);
			const result = await request(query, body);
			expect(result.status).toBe(200);
			return result.json();
		};
		let data = await loadView('quiethours', plan, io);
		let writable = true;
		const engine = componentEngine(() => ({
			page: 'quiethours',
			plan,
			data,
			writable,
			io,
			commit(next) {
				data = next;
			}
		}));
		const record = engine.use('settings', 'me');
		expect(record.quietHours).toBe(true);
		expect(Object.keys(record)).toEqual(['quietHours', 'start', 'end']);
		expect(() => engine.use('settings', OTHER.id)).toThrow();
		await expect(engine.update('settings', 'me', { start: '15:00' })).rejects.toThrow();
		await expect(engine.update('settings', 'me', { unknown: true })).rejects.toThrow();
		writable = false;
		await expect(engine.update('settings', 'me', { quietHours: false })).rejects.toThrow();
		await expect(engine.run('changeNotifications')).rejects.toThrow();
		writable = true;
		const run = pageActions('quiethours', plan, io);
		expect(await run('local.expanded', true, data)).toEqual({ local: { expanded: true } });
		await expect(
			engine.update('settings', 'me', { quietHours: { enabled: true } as unknown as boolean })
		).rejects.toThrow();
		expect(posts).toEqual([]);
		await engine.update('settings', 'me', { quietHours: false });
		expect(record.quietHours).toBe(false);
		expect(data.settings).toEqual({ quietHours: false, start: '22:00', end: '08:00' });
		const quiet = { enabled: true, start: '21:03', end: '07:50' };
		const settings = pageActions('settings', views.bindings.settings!, io);
		await settings('changeNotifications', { quiet: { ...quiet, extra: true }, actor: 'wrong' }, {});
		await engine.update('settings', 'me', { quietHours: false });
		expect(posts).toEqual([
			{ quiet: { enabled: false } },
			{ quiet },
			{ quiet: { enabled: false } }
		]);
		expect(record).toEqual({ start: quiet.start, end: quiet.end, quietHours: false });
		const before = forwards;
		const query = { page: 'quiethours', operation: 'changeNotifications' };
		for (const body of [
			{ quiet },
			{ 'quiet.enabled': true },
			{ quiet: { start: '15:30' } },
			{ quiet: { enabled: [true] } }
		])
			expect((await request(query, body)).status).toBe(404);
		expect((await request(query, { quiet: { enabled: true } }, other)).status).toBe(404);
		expect(
			(await request({ page: 'quiethours', operation: 'notifications' }, undefined, other)).status
		).toBe(404);
		expect((await request(query, { quiet: { enabled: true } }, '')).status).toBe(404);
		expect(forwards).toBe(before);
		expect(await loadView('quiethours', plan, io)).toEqual(data);
	} finally {
		await hub.close();
	}
});
