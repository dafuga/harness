import { chmodSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { startRelay, type RelayFixture } from '../../../packages/relay/test/support/relayFixture';
import {
	exportRemoteKeys,
	remoteKeys,
	shownViewerCode,
	toBase64Url
} from '../../../packages/remote/src/index';
import { expectNoPlaintext } from '../../../packages/remote/test/support/plaintextCanary';
import { PrivateBrowserRelayRepository } from '../../../src/repositories/execution-runtimes/PrivateBrowserRelayRepository';
import { read } from '../../support/privateBrowserStream';
import { admit, relayedBrowser, settle, watch } from '../../support/privateBrowserRelay';

/** The real relay Worker, over real sockets. The page is synthetic. */
let relay: RelayFixture;
beforeAll(async () => void (relay = await startRelay()), 60_000);
afterAll(() => relay?.stop());

const page = 'a'.repeat(16);
const picture = 'synthetic-picture-canary'.repeat(7000);
const typed = 'synthetic-typed-password-canary';

const denied = { code: 'method-denied' };
const commitment = 'A'.repeat(43);

test('a device sees the page only after the iPhone confirmed the code it shows', async () => {
	const { carried, start, connect, hostId } = await relayedBrowser(relay);
	const { host, view, page: reached } = await start();
	const credentials = await connect();
	const waiting = await watch(credentials);
	const code = await waiting.show();
	expect(code).toMatch(/^\d{6}$/);
	for (const method of ['browserStatus', 'browserFrame', 'browserControl'])
		await expect(waiting.call(method, { after: 0 }), method).rejects.toMatchObject(denied);
	expect(await host.approve(code)).toBe(true);
	expect(await host.approve(code), 'a code works once').toBe(false);
	expect(view.frame).not.toHaveBeenCalled();
	const viewer = await watch(credentials);
	expect(viewer.attached).toMatchObject({ grant: { projects: [], agents: false } });
	view.frame.mockResolvedValue({ page, sequence: 5, width: 1280, height: 800, data: picture });
	expect((await viewer.call('browserFrame', { after: 0 })).frame.data).toBe(picture);
	const { lease } = await viewer.take();
	const events = [{ type: 'text', text: typed }];
	await viewer.call('browserInput', { lease: lease.id, page, sequence: 1, events });
	expect(reached).toContain('text');
	const stored = JSON.stringify(await relay.rows(hostId));
	const secrets = [picture.slice(0, 48), typed, 'shop.example', 'Synthetic tablet'];
	expectNoPlaintext([...carried, stored], [...secrets, 'browserFrame', 'browserInput']);
	viewer.connection.close();
	await host.close();
}, 40_000);

test('a Hub that hands out its own key and forwards everything gets a different code', async () => {
	const { start, connect } = await relayedBrowser(relay);
	const { host, view } = await start();
	const between = await watch(await connect());
	const [fake, own] = [await remoteKeys(), await remoteKeys()];
	const tricked = { hostKey: toBase64Url(fake.publicKey), keys: await exportRemoteKeys(own) };
	// The person's device talks to the Hub's key. Every number it sends reaches the real computer.
	const shown = await shownViewerCode(tricked, between.call);
	expect(await host.approve(shown), 'the person types what their device shows').toBe(false);
	await expect.poll(() => between.states.at(-1), settle).toBe('revoked');
	expect(view.frame).not.toHaveBeenCalled();
	await host.close();
}, 40_000);

test('a code that was seen cannot be tried again and again, and nobody can choose one', async () => {
	const { start, connect, ask } = await relayedBrowser(relay);
	const { host } = await start();
	for (let tries = 0; tries < 10; tries++) {
		const viewer = await watch(await connect());
		if (tries === 0) {
			await viewer.call('browserPair', { commitment });
			await expect(viewer.call('browserPair', { commitment })).rejects.toMatchObject(denied);
			await expect(viewer.call('browserPair', { number: commitment })).rejects.toMatchObject(
				denied
			);
			await expect(viewer.show(), 'one try for each device').rejects.toMatchObject(denied);
		}
		viewer.connection.close();
	}
	const { pairing, pending } = await ask();
	await expect.poll(() => pairing.poll(pending), settle).toBe('denied');
	await host.close();
}, 40_000);

test('a device nobody confirms is sent away, and one without a Hub session never gets in', async () => {
	const browser = await relayedBrowser(relay);
	const { host } = await browser.start(400);
	await browser.ask({ session: '', expected: 403 });
	const left = await watch(await browser.connect());
	const code = await left.show();
	await expect.poll(() => left.states.at(-1), settle).toBe('revoked');
	expect(await host.approve(code)).toBe(false);
	await host.close();
	const { host: next } = await browser.start();
	expect(await admit(browser, next), 'its Hub session can still connect').toBeDefined();
	await next.close();
}, 40_000);

test('an approval survives a restart, and taking it back ends the connection for good', async () => {
	const browser = await relayedBrowser(relay);
	const { path, start, hostId } = browser;
	const first = await start();
	const keys = await remoteKeys();
	await admit({ connect: () => browser.connect(keys) }, first.host);
	const credentials = await browser.connect(keys);
	const again = await watch(credentials);
	expect(await again.call('browserStatus'), 'a known key needs no new code').toMatchObject({
		state: 'watching'
	});
	again.connection.close();
	await first.host.close();
	expect(statSync(path).mode & 0o777).toBe(0o600);
	const { host, kept } = await start();
	const viewer = await watch(credentials);
	expect(await viewer.call('browserStatus')).toMatchObject({ state: 'watching' });
	await host.revoke(credentials.deviceId);
	await expect.poll(() => viewer.states.at(-1), settle).toBe('revoked');
	expect(kept.device(credentials.deviceId)).toBeUndefined();
	expect(PrivateBrowserRelayRepository.open(path).device(credentials.deviceId)).toBeUndefined();
	await expect(watch(credentials)).rejects.toThrow();
	expect(JSON.stringify(await relay.rows(hostId))).not.toContain(credentials.deviceId);
	await host.close();
	kept.revoke('e'.repeat(40));
	const last = await start();
	await expect.poll(() => last.kept.owed(), settle).toEqual([]);
	await last.host.close();
}, 40_000);

test('a lost relay takes control away and keeps the agent out until a person returns', async () => {
	const browser = await relayedBrowser(relay);
	const { host, gate, page: reached } = await browser.start();
	const viewer = await watch(await admit(browser, host));
	await viewer.take();
	expect(await gate.read(read), 'the agent is out').toBeUndefined();
	await host.close();
	expect(reached).not.toContain('checked');
	expect(await gate.read(read), 'and stays out until a person returns').toBeUndefined();
	await expect.poll(() => viewer.states.at(-1), settle).toBe('offline');
	viewer.connection.close();
}, 40_000);

test('an altered or shared identity file stops the start without quoting it', async () => {
	const { path } = await relayedBrowser(relay);
	const text = readFileSync(path, 'utf8');
	const { credential } = JSON.parse(text) as { credential: string };
	const refused = () => {
		try {
			PrivateBrowserRelayRepository.open(path);
		} catch (error) {
			return String(error);
		}
		return 'opened';
	};
	chmodSync(path, 0o644);
	expect(refused()).toContain('missing or unprotected');
	chmodSync(path, 0o600);
	writeFileSync(path, text.replace('"devices":[]', '"devices":[{}]'));
	expect(refused()).toContain('missing or unprotected');
	expect(refused()).not.toContain(credential);
}, 20_000);
