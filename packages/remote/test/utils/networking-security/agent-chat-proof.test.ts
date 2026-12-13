import { measureWorkload } from '../../../../../test/support/measureWorkload';
import { expect, test } from 'vitest';
import {
	agentChatProof,
	verifyAgentChatProof
} from '../../../src/utils/networking-security/agentChatProof';
import { toBase64Url } from '../../../src/utils/networking-security/remoteBytes';
import { sealedDevice } from '../../../src/utils/networking-security/sealedDevice';

const now = 1_795_973_000_000;

test('a proof authenticates one account, device, verb, path and body for a bounded time', () =>
	measureWorkload(
		'remote.function.networking-security-agent-chat-proof',
		'device-request-proof',
		async () => {
			const device = await sealedDevice();
			const binding = {
				account: 'google:fixture',
				device: device.deviceId,
				method: 'POST',
				path: '/api/sync/v1/chats/test/thread?after=3',
				body: 'opaque request body'
			};
			const pub = toBase64Url(device.signingPublic);
			const proof = await agentChatProof(binding, device.signing.privateKey, now);
			expect(await verifyAgentChatProof(binding, proof, pub, now)).toBe(true);
			for (const key of Object.keys(binding) as (keyof typeof binding)[]) {
				expect(await verifyAgentChatProof({ ...binding, [key]: 'changed' }, proof, pub, now)).toBe(
					false
				);
			}
			expect(await verifyAgentChatProof(binding, proof, pub, now + 70_001)).toBe(false);
			expect(await verifyAgentChatProof(binding, proof, pub, now - 10_001)).toBe(false);
			expect(
				await verifyAgentChatProof(
					binding,
					proof,
					toBase64Url((await sealedDevice()).signingPublic),
					now
				)
			).toBe(false);
		}
	));
