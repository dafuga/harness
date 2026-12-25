import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { RelaySocketAdapter } from '../../../packages/desktop/src/adapters/networking-security/RelaySocketAdapter';
import { admitPrivateBrowser } from '../../../packages/hub/src/services/networking-security/admitPrivateBrowser';
import type { PrivateBrowserWay } from '../../../packages/hub/src/services/networking-security/admitPrivateBrowser.types';
import { startRelay, type RelayFixture } from '../../../packages/relay/test/support/relayFixture';
import { DeviceConnectionService, remoteKeys } from '../../../packages/remote/src/index';
import { relayedBrowser, settle } from '../../support/privateBrowserRelay';

/** The Hub page's own way in, against the real relay Worker and the real executor services. */
let relay: RelayFixture;
beforeAll(async () => void (relay = await startRelay()), 60_000);
afterAll(() => relay?.stop());

const sockets = new RelaySocketAdapter();
const client = { kind: 'web' as const, name: 'fixture' };

/** One browser tab's device. `shown` outlives a reload, like its stored keys. */
async function device(browser: Awaited<ReturnType<typeof relayedBrowser>>) {
	const keys = await remoteKeys();
	let known = false;
	const way: PrivateBrowserWay = {
		pair: () => browser.connect(keys),
		open: (credentials) =>
			new DeviceConnectionService({
				credentials,
				client,
				open: (url, headers) => sockets.open(url, headers)
			}),
		shown: { known: async () => known, keep: async () => void (known = true) }
	};
	const enter = () => {
		const stop = new AbortController();
		const codes: (string | undefined)[] = [];
		const lost = vi.fn();
		const hooks = { signal: stop.signal, lost, code: (value?: string) => void codes.push(value) };
		const peer = admitPrivateBrowser(browser.hostId, way, hooks);
		peer.catch(() => undefined);
		return { peer, codes, lost, stop };
	};
	return { enter, forget: () => void (known = false) };
}

test('a new device shows its code, gets a new one after a wrong try, and then sees the page', async () => {
	const browser = await relayedBrowser(relay);
	const { host } = await browser.start();
	const { enter, forget } = await device(browser);
	const first = enter();
	await expect.poll(() => first.codes.length, settle).toBe(1);
	const [code] = first.codes;
	expect(code).toMatch(/^\d{6}$/);
	expect(await host.approve(code === '000000' ? '000001' : '000000')).toBe(false);
	await expect.poll(() => first.codes.length, settle).toBe(3);
	expect(first.codes[1]).toBeUndefined();
	expect(await host.approve(first.codes[2]!)).toBe(true);
	const peer = await first.peer;
	expect(first.codes.at(-1)).toBeUndefined();
	expect(await peer.request('browserStatus', {})).toMatchObject({ state: 'watching' });
	peer.close();
	expect(first.lost, 'closing it here is not a lost connection').not.toHaveBeenCalled();

	const again = enter();
	const second = await again.peer;
	expect(again.codes, 'a known device needs no code').toEqual([]);
	again.stop.abort();
	expect(await second.request('browserStatus', {}), 'leaving can still hand back').toMatchObject({
		state: 'watching'
	});

	forget();
	await expect(enter().peer, 'a computer that never asked for a code').rejects.toThrow(
		'never asked for a code'
	);
	second.close();
	await host.close();
}, 60_000);

test('the page hears once that the connection dropped, and nothing after it left', async () => {
	const browser = await relayedBrowser(relay);
	const { host } = await browser.start();
	const { enter } = await device(browser);
	const left = enter();
	await expect.poll(() => left.codes.length, settle).toBe(1);
	left.stop.abort();
	await expect(left.peer).rejects.toThrow();
	expect(left.codes).toHaveLength(1);
	expect(left.lost).not.toHaveBeenCalled();

	const stays = enter();
	await expect.poll(() => stays.codes.length, settle).toBe(1);
	await host.approve(stays.codes[0]!);
	await stays.peer;
	await host.close();
	await expect.poll(() => stays.lost.mock.calls.length, settle).toBe(1);
}, 60_000);
