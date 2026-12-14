import { expect, test } from 'vitest';
import { readComputers } from '../../src/components/networking-security/remoteHostsClient';
import { remoteHostsData } from '../../src/lib/networking-security/remoteHostsData';
import type { BrowserApi } from '../../src/utils/browserApi';
import type { HubRemoteRuntime } from '../../src/utils/networking-security/hubRemote';

const owner = { id: 'google:owner-1' };
const hostId = 'a'.repeat(40);

function fakeRemote(): HubRemoteRuntime {
	return {
		origin: 'https://relay.example',
		relay: {
			computers: async (_owner, accountOnly) => [
				{
					hostId,
					name: accountOnly ? 'Linked Mac' : 'All Mac',
					online: true,
					registeredAt: 1,
					devices: []
				}
			],
			unregister: async () => ({ ok: true as const }),
			pairingKey: async () => ({ hostId, hostKey: 'k'.repeat(43) })
		} as unknown as HubRemoteRuntime['relay']
	};
}

test('remoteHostsData lists computers, preserves remote-disabled refusal, and validates hostId', async () => {
	const data = remoteHostsData(fakeRemote(), owner);
	expect(await data.computers(true)).toEqual({
		computers: [expect.objectContaining({ hostId, name: 'Linked Mac' })]
	});
	expect(await data.computers(false)).toEqual({
		computers: [expect.objectContaining({ hostId, name: 'All Mac' })]
	});
	expect(await data.pairingKey(hostId)).toEqual({
		hostId,
		hostKey: 'k'.repeat(43),
		origin: 'https://relay.example'
	});
	expect(await data.unregister(hostId)).toEqual({ ok: true });

	await expect(data.unregister('../bad')).rejects.toMatchObject({ code: 'invalid-input' });
	await expect(remoteHostsData(null, owner).computers(true)).rejects.toMatchObject({
		code: 'remote-disabled'
	});
});

test('readComputers transport calls GET /api/remote/hosts with optional linked=1 query', async () => {
	const calls: [string, unknown][] = [];
	const api = {
		get: async (path: string, query?: Record<string, string>) => {
			calls.push([path, query]);
			return { computers: [] };
		}
	} as unknown as BrowserApi;

	await readComputers(api);
	await readComputers(api, { linked: true });
	expect(calls).toEqual([
		['/api/remote/hosts', undefined],
		['/api/remote/hosts', { linked: '1' }]
	]);
});
