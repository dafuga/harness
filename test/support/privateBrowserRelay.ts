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
	type PendingPairing
} from '../../packages/remote/src/index';
import { PrivateBrowserRelayRepository } from '../../src/repositories/execution-runtimes/PrivateBrowserRelayRepository';
import { PrivateBrowserRelayService } from '../../src/services/execution-runtimes/PrivateBrowserRelayService';
import { type Answer, phoneSize, streamFixture } from './privateBrowserStream';

export const settle = { timeout: 15_000, interval: 25 };
const owner = { id: 'google:synthetic-owner' };
const holder = 'c'.repeat(64);
const sockets = new RelaySocketAdapter();
const open = (url: string, headers: Record<string, string>) => sockets.open(url, headers);

/** The browser's computer at a real relay, with everything its socket carries written down. */
export async function relayedBrowser(relay: RelayFixture) {
	const path = join(mkdtempSync(join(tmpdir(), 'browser-relay-')), 'viewer-relay.json');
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
			open: listen
		});
		host.start();
		await expect.poll(() => host.online, settle).toBe(true);
		return { ...run, host, kept };
	};
	/** A Hub page that shows this code and waits for the iPhone. */
	const ask = async (code: string, { session = holder, expected = 200, shown = true } = {}) => {
		const pairing = new DevicePairingService();
		const input = { origin: relay.origin, hostId, pairingId: randomId(16), code };
		const request = shown ? 'requestShown' : 'requestAccount';
		const pending = await pairing[request](
			{ ...input, deviceName: 'Synthetic tablet', platform: 'web' },
			hostKey,
			async (sealed) => {
				const { pairingId } = input;
				const who = { owner, hostId, ...(session && { holder: session }) };
				const sent = await relay.manage('pairing-request', { ...who, pairingId, request: sealed });
				expect(sent.status).toBe(expected);
			}
		);
		return { pairing, pending };
	};
	return { path, hostId, carried, start, ask };
}

export type Asked = { pairing: DevicePairingService; pending: PendingPairing };

/** An approved device's connection. */
export async function watch(credentials: DeviceCredentials) {
	const client = { kind: 'web' as const, name: 'fixture' };
	const connection = new DeviceConnectionService({ credentials, client, open });
	const states: string[] = [];
	connection.onStatus((state) => void states.push(state));
	const attached = await connection.connect();
	const call = (method: string, input = {}) =>
		connection.wire.request<Answer>(method as never, input);
	const take = () => call('browserControl', { action: 'take', size: phoneSize });
	return { connection, states, attached, call, take };
}
