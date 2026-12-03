import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'vitest';
import { VaultBrokerClientAdapter } from '../../../src/adapters/accounts-access/VaultBrokerClientAdapter';
import { ViewerDeviceRepository } from '../../../src/repositories/execution-runtimes/ViewerDeviceRepository';
import { VaultExecutorKeyRepository } from '../../../src/repositories/accounts-access/VaultExecutorKeyRepository';
import { serveCredentialBroker } from '../../../src/workflows/accounts-access/serveCredentialBroker';
import { agentRequest } from './broker';
import { FakePhone, randomNonce } from './phone';

export const viewerHost = 'private-viewer.example.test';
export const viewerOrigin = `https://${viewerHost}`;
export const viewerProof = {
	host: viewerHost,
	'cf-access-jwt-assertion': 'synthetic-access-assertion'
};

export async function brokerWithViewer(root: string, now: () => number) {
	const executable = join(root, 'tracker');
	await writeFile(executable, '#!/bin/sh\nprintf "%s\\n" "$@" > "$0.args"\n', { mode: 0o700 });
	const devices = new ViewerDeviceRepository(join(root, 'pairing'), now);
	const phone = new FakePhone();
	const trust = await writeTrust(join(root, 'trust'), phone);
	const agentSocket = join(root, 'agent.sock');
	const agentUid = process.getuid?.() === 65534 ? 65533 : 65534;
	new VaultExecutorKeyRepository(root).create();
	const broker = await serveCredentialBroker({
		socket: join(root, 'vault', 'broker.sock'),
		state: root,
		trust,
		origin: viewerOrigin,
		privateBrowserExecutor: {
			agent: {
				socketPath: agentSocket,
				agentUid,
				deviceId: phone.deviceId,
				peerUid: () => agentUid,
				reviewedRead: async () => 'reviewed result'
			},
			cleanup: viewerCleanup,
			reviewedField: () => undefined,
			submitField: async () => undefined,
			viewer: {
				port: 0,
				assets: root,
				pairedDevice: 'vault',
				remote: {
					host: viewerHost,
					devices,
					authorize: async (assertion) =>
						assertion === viewerProof['cf-access-jwt-assertion'] ? Date.now() + 10_000 : undefined
				},
				tracker: { executable, item: 'fixture1' },
				pipe: () => {
					throw new Error('No screen was requested');
				},
				prepare: () => expectAgentReadPaused(agentSocket)
			}
		}
	});
	return { broker, agentSocket, args: `${executable}.args`, devices, phone };
}

/** Trust the fake phone as the only approver device. */
async function writeTrust(trust: string, phone: FakePhone) {
	const { deviceId: id, signingKey, decisionKey } = phone;
	const devices = [{ id, role: 'approver', signingKey, decisionKey }];
	await writeFile(trust, JSON.stringify({ devices }));
	return trust;
}

const viewerCleanup = {
	revokeInput: async () => undefined,
	disposeForm: async () => undefined,
	verifyResult: async () => true
};

export async function expectAgentReadPaused(socket: string): Promise<void> {
	expect((await agentRequest(socket, '/read'))[0]).toBe(409);
}

export async function verifyFixtureViewerGrant(
	socketPath: string,
	phone: FakePhone,
	scopeOrigin: string,
	{ code, otherCode }: { code: string; otherCode?: string }
) {
	const client = new VaultBrokerClientAdapter({ socketPath });
	const challenge = '/v1/private-browser/challenge';
	const path = '/v1/private-browser/viewer-grant';
	const scope = { path, expiresAt: Date.now() + 20_000 };
	await expect(client.call(path, { code })).rejects.toMatchObject({ status: 400 });
	const wrongPhone = new FakePhone('unassigned-phone');
	const denied = wrongPhone.prove(scopeOrigin, challenge, randomNonce(), scope);
	await expect(client.call(challenge, denied)).rejects.toMatchObject({ status: 403 });
	const { nonce: generic } = await client.call<{ nonce: string }>('/v1/device/challenge', {
		deviceId: phone.deviceId
	});
	const unscoped = phone.prove(scopeOrigin, path, generic, { code });
	await expect(client.call(path, unscoped)).rejects.toMatchObject({ status: 401 });
	const signGrant = async (usePollingKey = false) => {
		const { nonce } = await client.call<{ nonce: string }>(
			challenge,
			phone.prove(scopeOrigin, challenge, randomNonce(), scope)
		);
		return usePollingKey
			? phone.prove(scopeOrigin, path, nonce, { code })
			: phone.proveDecision(scopeOrigin, path, nonce, { code });
	};
	await expect(client.call(path, await signGrant(true))).rejects.toMatchObject({ status: 401 });
	if (otherCode) {
		const payload = Buffer.from(JSON.stringify({ code: otherCode })).toString('base64url');
		await expect(client.call(path, { ...(await signGrant()), payload })).rejects.toMatchObject({
			status: 401
		});
	}
	const grant = await signGrant();
	expect(await client.call(path, grant)).toEqual({ status: 'approved' });
	await expect(client.call(path, grant)).rejects.toMatchObject({ status: 401 });
}
