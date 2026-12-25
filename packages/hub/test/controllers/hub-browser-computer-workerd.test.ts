import { copyFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { RelayLinkService } from '../../../desktop/src/services/networking-security/remote-host-service/relay-link-service/RelayLinkService';
import { RelaySocketAdapter } from '../../../desktop/src/adapters/networking-security/RelaySocketAdapter';
import { RemoteRegistrationAdapter } from '../../../desktop/src/lib/development-tooling/desktop-initialization/RemoteRegistrationAdapter';
import { registerBrowserComputer } from '../../../desktop/src/lib/development-tooling/desktop-initialization/initialize-desktop/registerBrowserComputer';
import { PrivateBrowserRelayRepository } from '../../../../src/repositories/execution-runtimes/PrivateBrowserRelayRepository';
import { RELAY_ORIGIN, startHubRelay } from '../support/hubRelayFixture';

/** The executor's identity, the Mac app's code, the hub's own API and the real relay. */
let run: Awaited<ReturnType<typeof startHubRelay>>;
beforeAll(async () => void (run = await startHubRelay()), 60_000);
afterAll(() => run?.stop());

const origin = 'https://hub.example';
const owner = { id: 'google:fixture-owner', email: 'o@gmail.com', name: 'O', emailVerified: true };
const row = (hostId: string, online: boolean) => ({
	hostId,
	sessionId: hostId,
	title: 'Private browser',
	computerName: 'Browser computer',
	online
});
const list = async (path: string, session = 'session-owner') =>
	(await run.hub(session, 'GET', path)).json();

/** The app's registration, with its Hub calls sent to the hub under test. */
function macApp(session: string | null) {
	const sent: string[] = [];
	const fetcher = async (target: string | URL | Request, init?: RequestInit) => {
		const path = new URL(String(target)).pathname;
		if (path === '/api/auth/status') return Response.json({ actor: owner, configured: true });
		sent.push(String(init?.body));
		const body: unknown = JSON.parse(String(init?.body));
		return run.hub(session, 'POST', path.replace('/api/remote', ''), body);
	};
	const credentials = async () => session && { origin, principalId: owner.id, token: 'synthetic' };
	const registration = new RemoteRegistrationAdapter({
		origin,
		credentials: async () => (await credentials()) || null,
		fetch: fetcher as typeof fetch
	});
	const print = vi.fn<(line: string) => void>();
	const register = (path: string) => registerBrowserComputer(path, { registration, print });
	return { register, sent, printed: () => JSON.parse(print.mock.lastCall![0]) as unknown };
}

async function executor() {
	const folder = mkdtempSync(join(tmpdir(), 'browser-registration-'));
	const secret = join(folder, 'viewer-relay.json');
	const identity = await PrivateBrowserRelayRepository.create(secret);
	const values = await identity.registration();
	const file = join(folder, 'public.json');
	writeFileSync(file, JSON.stringify(values));
	return { folder, secret, identity, values, file };
}

test('the browser registers through the Mac app and stays off every list of computers', async () => {
	const { identity, values, file } = await executor();
	const app = macApp('session-owner');
	expect(await app.register(file)).toBe(true);
	expect(app.printed()).toMatchObject({ hostId: values.hostId, origin: RELAY_ORIGIN });
	expect(await list('/hosts')).toEqual({ computers: [] });
	expect(await list('/hosts?linked=1')).toEqual({ computers: [] });
	expect(await list('/browsers')).toEqual({ browsers: [row(values.hostId, false)] });
	expect(await list('/browsers', 'session-other')).toEqual({ browsers: [] });

	const sockets = new RelaySocketAdapter();
	const link = new RelayLinkService({
		...(await identity.identity()),
		origin: run.relay.origin,
		open: (url, headers) => sockets.open(url, headers),
		onFrame: () => undefined,
		onState: () => undefined
	});
	link.start();
	await expect
		.poll(() => list('/browsers'), { timeout: 10_000 })
		.toEqual({ browsers: [row(values.hostId, true)] });
	expect(await list('/hosts?linked=1'), 'also while it is online').toEqual({ computers: [] });
	const facts = { taskTitle: 'Check a date', agentName: 'Architect', state: 'needs' as const };
	await link.command({ type: 'host-facts', facts });
	expect(await list('/browsers')).toEqual({
		browsers: [{ ...row(values.hostId, true), ...facts }]
	});
	link.stop();
	await expect
		.poll(() => list('/browsers'), { timeout: 10_000 })
		.toEqual({ browsers: [row(values.hostId, false)] });
}, 30_000);

test('only the signed-in Mac app registers it, and only the hub gives its name', async () => {
	const { values, file } = await executor();
	expect((await run.hub('session-browser', 'POST', '/browsers', values)).status).toBe(403);
	expect((await run.hub(null, 'POST', '/browsers', values)).status).toBe(401);
	const signedOut = macApp(null);
	expect(await signedOut.register(file)).toBe(false);
	expect(signedOut.printed()).toEqual({ error: 'Sign in to Harness Hub in the app first.' });
	const named = { ...values, name: ' harness-private-browser ' };
	expect((await run.hub('session-owner', 'POST', '/hosts', named)).status).toBe(400);
	const stolen = { ...values, hostId: 'b'.repeat(40) };
	expect((await run.hub('session-owner', 'POST', '/browsers', stolen)).status).toBe(400);
	expect((await run.hub('session-owner', 'DELETE', '/browsers')).status).toBe(405);
}, 30_000);

test('the private identity file, or one with anything extra, is never sent', async () => {
	const { folder, secret, values } = await executor();
	const copy = join(folder, 'copy.json');
	copyFileSync(secret, copy);
	const extra = join(folder, 'extra.json');
	writeFileSync(extra, JSON.stringify({ ...values, name: 'x' }));
	const app = macApp('session-owner');
	for (const path of [secret, copy, extra, folder, join(folder, 'none.json')]) {
		expect(await app.register(path), path).toBe(false);
		expect(app.printed()).toEqual({
			error: 'Use the file that harness credential viewer-key printed.'
		});
	}
	expect(app.sent).toEqual([]);
});
