import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { RelaySocketAdapter } from '../../packages/desktop/src/adapters/networking-security/RelaySocketAdapter';
import type { RelayFixture } from '../../packages/relay/test/support/relayFixture';
import {
	DeviceConnectionService,
	DevicePairingService,
	randomId,
	type DeviceCredentials,
	shownViewerCode,
	type RemoteKeyPair
} from '../../packages/remote/src/index';
import { PrivateBrowserRelayRepository } from '../../src/repositories/execution-runtimes/PrivateBrowserRelayRepository';
import { viewerRelayFile } from '../../src/repositories/execution-runtimes/PrivateBrowserRelayRepository.types';
import { PrivateBrowserRelayService } from '../../src/services/execution-runtimes/PrivateBrowserRelayService';
import { type Answer, phoneSize, streamFixture } from './privateBrowserStream';

export const settle = { timeout: 15_000, interval: 25 };
const owner = { id: 'google:synthetic-owner' };
const holder = 'c'.repeat(64);
const sockets = new RelaySocketAdapter();
const open = (url: string, headers: Record<string, string>) => sockets.open(url, headers);

const newFolder = () => mkdtempSync(join(tmpdir(), 'browser-relay-'));

/** The browser's computer at a real relay, with everything its socket carries written down. */
export async function relayedBrowser(relay: RelayFixture, folder = newFolder()) {
	const path = join(folder, viewerRelayFile);
	const devices = await PrivateBrowserRelayRepository.create(path);
	const registration = await devices.registration();
	const { hostId, hostKey } = registration;
	const body = { owner, holder, accountLinked: true, name: 'Private browser', ...registration };
	expect((await relay.manage('register', body)).status).toBe(200);
	const carried: string[] = [];
	const listen = (url: string, headers: Record<string, string>) => {
		const socket = open(url, headers);
		socket.onMessage((text) => void carried.push(text));
		return { ...socket, send: (text: string) => (carried.push(text), socket.send(text)) };
	};
	/** A start of the executor, from what the last one left on disk. */
	const start = async (codeMs?: number) => {
		const kept = PrivateBrowserRelayRepository.open(path);
		const run = await streamFixture({ approved: (id) => kept.device(id) !== undefined });
		const host = new PrivateBrowserRelayService({
			identity: await kept.identity(),
			name: 'Private browser',
			origin: relay.origin,
			retryMs: [50],
			codeMs,
			devices: kept,
			stream: run.stream,
			facts: () => ({}),
			open: listen
		});
		host.start();
		await expect.poll(() => host.online, settle).toBe(true);
		return { ...run, host, kept };
	};
	/** A signed-in Hub page asks for a connection. It gets one that shows nothing yet. */
	const ask = async ({ session = holder, expected = 200, keys = undefined as Keys } = {}) => {
		const pairing = new DevicePairingService();
		const input = { origin: relay.origin, hostId, pairingId: randomId(16), code: '' };
		const pending = await pairing.requestAccount(
			{ ...input, deviceName: 'Synthetic tablet', platform: 'web' },
			hostKey,
			async (request) => {
				const { pairingId } = input;
				const who = { owner, hostId, ...(session && { holder: session }) };
				const sent = await relay.manage('pairing-request', { ...who, pairingId, request });
				expect(sent.status).toBe(expected);
			},
			keys
		);
		return { pairing, pending };
	};
	const connect = async (keys?: Keys) => {
		const { pairing, pending } = await ask({ keys });
		await expect.poll(() => pairing.poll(pending), settle).toBe('approved');
		return pairing.exchange(pending);
	};
	return { path, hostId, carried, start, ask, connect, listed: () => listed(relay, hostId) };
}

/** What the owner's list may say about it. */
async function listed(relay: RelayFixture, hostId: string) {
	const reply = await relay.manage('summary', { owner, hostId });
	return ((await reply.json()) as { facts?: object }).facts;
}

type Keys = RemoteKeyPair | undefined;

/** A device's connection: approved, or still showing its code. */
export async function watch(credentials: DeviceCredentials) {
	const client = { kind: 'web' as const, name: 'fixture' };
	const connection = new DeviceConnectionService({ credentials, client, open });
	const states: string[] = [];
	connection.onStatus((state) => void states.push(state));
	const attached = await connection.connect();
	const call = (method: string, input = {}) =>
		connection.wire.request<Answer>(method as never, input);
	const take = () => call('browserControl', { action: 'take', size: phoneSize });
	const show = () => shownViewerCode(credentials, call);
	return { connection, states, attached, call, take, show };
}

/** The whole way in: connect, show the code, and the person types it into the iPhone Vault. */
export async function admit(
	browser: { connect(): Promise<DeviceCredentials> },
	host: PrivateBrowserRelayService
): Promise<DeviceCredentials> {
	const credentials = await browser.connect();
	const viewer = await watch(credentials);
	expect(await host.approve(await viewer.show())).toBe(true);
	await expect.poll(() => viewer.states.at(-1), settle).toBe('offline');
	return credentials;
}
