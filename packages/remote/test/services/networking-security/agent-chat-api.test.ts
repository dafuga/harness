import { measureWorkload } from '../../../../../test/support/measureWorkload';
import { expect, test, vi } from 'vitest';
import { AgentChatApiService } from '../../../src/services/networking-security/AgentChatApiService';
import { verifyAgentChatProof } from '../../../src/utils/networking-security/agentChatProof';
import { toBase64Url } from '../../../src/utils/networking-security/remoteBytes';
import { sealedDevice } from '../../../src/utils/networking-security/sealedDevice';

const now = 1_795_973_000_000;
const account = 'google:synthetic-fixture';
const chatId = 'A'.repeat(43);
const scope = 'B'.repeat(21) + 'A';

test('live transport sends only the sealed record and binds every write to the chat path and body', () =>
	measureWorkload(
		'remote.service.networking-security-agent-chat-api',
		'signed-append',
		async () => {
			const device = await sealedDevice();
			const fetcher = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
				const request = new Request(url, init);
				const path = new URL(request.url).pathname;
				expect(path).toBe('/api/sync/v1/chats/' + scope + '/' + chatId);
				expect(request.redirect).toBe('error');
				expect(request.cache).toBe('no-store');
				const body = await request.text();
				expect(JSON.parse(body)).toEqual({ envelope: 'wire-record', target: device.deviceId });
				const proof = request.headers.get('X-Harness-Chat-Proof')!;
				expect(
					await verifyAgentChatProof(
						{
							account,
							device: device.deviceId,
							method: 'POST',
							path,
							body
						},
						proof,
						toBase64Url(device.signingPublic),
						now
					)
				).toBe(true);
				return Response.json({ sequence: 23 }, { status: 201 });
			});
			const service = new AgentChatApiService({
				account,
				device: device.deviceId,
				scope,
				origin: 'https://harness.invalid',
				signingKey: device.signing.privateKey,
				now: () => now,
				fetcher
			});
			expect(
				await service.append(
					{
						chatId,
						id: 'C'.repeat(43),
						envelope: 'wire-record'
					},
					device.deviceId
				)
			).toEqual({ sequence: 23 });
			expect(fetcher).toHaveBeenCalledOnce();
		}
	));

test('live transport rejects other paths, insecure origins, and echos no provider error body', async () => {
	const device = await sealedDevice();
	const fetcher = vi.fn(async () => new Response('private provider text', { status: 403 }));
	const options = {
		account,
		device: device.deviceId,
		scope,
		origin: 'https://harness.invalid',
		signingKey: device.signing.privateKey,
		now: () => now,
		fetcher
	};
	expect(() => new AgentChatApiService({ ...options, origin: 'http://harness.invalid' })).toThrow(
		'Invalid'
	);
	const service = new AgentChatApiService(options);
	expect(() => service.read('../elsewhere')).toThrow('Invalid opaque chat identifier');
	await expect(service.read(chatId, { after: 2 })).rejects.toThrow(
		'Agent chat request failed (403).'
	);
	expect(fetcher).toHaveBeenCalledOnce();
});
