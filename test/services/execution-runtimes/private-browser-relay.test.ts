import { chmodSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { startRelay, type RelayFixture } from '../../../packages/relay/test/support/relayFixture';
import { expectNoPlaintext } from '../../../packages/remote/test/support/plaintextCanary';
import { PrivateBrowserRelayRepository } from '../../../src/repositories/execution-runtimes/PrivateBrowserRelayRepository';
import { read } from '../../support/privateBrowserStream';
import { type Asked, relayedBrowser, settle, watch } from '../../support/privateBrowserRelay';

/** The real relay Worker, over real sockets. The page is synthetic. */
let relay: RelayFixture;
beforeAll(async () => void (relay = await startRelay()), 60_000);
afterAll(() => relay?.stop());

const page = 'a'.repeat(16);
const picture = 'synthetic-picture-canary'.repeat(7000);
const typed = 'synthetic-typed-password-canary';

async function approved(
	host: { approve(code: string): Promise<boolean> },
	code: string,
	asked: Asked
) {
	await expect.poll(() => host.approve(code), settle).toBe(true);
	return asked.pairing.exchange(asked.pending);
}

test('a device sees the page only after the iPhone confirmed the code it shows', async () => {
	const { carried, start, ask, hostId } = await relayedBrowser(relay);
	const { host, view, page: reached } = await start();
	const asked = await ask('482913');
	await expect
		.poll(() => carried.some((text) => text.includes('pairing-request')), settle)
		.toBe(true);
	expect(await host.approve('482914')).toBe(false);
	expect(await asked.pairing.poll(asked.pending)).toBe('requested');
	const credentials = await approved(host, '482913', asked);
	expect(await host.approve('482913'), 'a code works once').toBe(false);
	const viewer = await watch(credentials);
	expect(viewer.attached).toMatchObject({ grant: { projects: [], agents: false } });
	view.frame.mockResolvedValue({ page, sequence: 5, width: 1280, height: 800, data: picture });
	expect((await viewer.call('browserFrame', { after: 0 })).frame.data).toBe(picture);
	const { lease } = await viewer.take();
	const events = [{ type: 'text', text: typed }];
	await viewer.call('browserInput', { lease: lease.id, page, sequence: 1, events });
	expect(reached).toContain('text');
	const stored = JSON.stringify(await relay.rows(hostId));
	const secrets = [picture.slice(0, 48), typed, 'shop.example', '482913', 'Synthetic tablet'];
	expectNoPlaintext([...carried, stored], [...secrets, 'browserFrame', 'browserInput']);
	viewer.connection.close();
	await host.close();
}, 40_000);

test('a device nobody confirms, one without a code and one without a Hub session never block the next', async () => {
	const { start, ask } = await relayedBrowser(relay);
	const { host } = await start(400);
	await ask('', { session: '', shown: false, expected: 403 });
	const plain = await ask('', { shown: false });
	await expect.poll(() => plain.pairing.poll(plain.pending), settle).toBe('denied');
	const left = await ask('111111');
	await ask('222222', { expected: 409 });
	await expect.poll(() => left.pairing.poll(left.pending), settle).toBe('denied');
	expect(await host.approve('111111')).toBe(false);
	await approved(host, '222222', await ask('222222'));
	await host.close();
}, 40_000);

test('an approval survives a restart, and taking it back ends the connection for good', async () => {
	const { path, start, ask, hostId } = await relayedBrowser(relay);
	const first = await start();
	const credentials = await approved(first.host, '305577', await ask('305577'));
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
}, 40_000);

test('a lost relay takes control away and keeps the agent out until a person returns', async () => {
	const { start, ask } = await relayedBrowser(relay);
	const { host, gate, page: reached } = await start();
	const viewer = await watch(await approved(host, '640021', await ask('640021')));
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
