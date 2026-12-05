import { toBase64Url } from '../../../remote/src/utils/networking-security/remoteBytes';
import { sealedChainEntry } from '../../../remote/src/utils/networking-security/sealedChainEntry';
import {
	sealedDevice,
	sealedDevicePublic
} from '../../../remote/src/utils/networking-security/sealedDevice';
import {
	newScopeKeys,
	scopeName,
	sealedScopeKeys
} from '../../../remote/src/utils/networking-security/sealedScopeKeys';
import type { SyncFixture } from './syncFixture.types';

/** An owner and one delivery device for a synthetic enrolled account. */
export async function enrollAgentChatFixture(worker: SyncFixture, account: string) {
	const [owner, receiver, keys] = await Promise.all([
		sealedDevice(),
		sealedDevice(),
		sealedScopeKeys(newScopeKeys())
	]);
	const scope = scopeName(keys);
	const genesis = await sealedChainEntry(owner, {
		seq: 0,
		prev: '',
		at: Date.now(),
		by: owner.deviceId,
		body: {
			type: 'genesis',
			account,
			devices: [
				sealedDevicePublic(owner, 'admin', [scope]),
				sealedDevicePublic(receiver, 'bot', [scope])
			],
			scopes: [{ scope, epoch: 0, commitment: toBase64Url(keys.commitment) }]
		}
	});
	const response = await worker.call('session-a', 'POST', 'chain', {
		body: genesis,
		headers: { 'X-Harness-Device': owner.deviceId }
	});
	if (response.status !== 201) throw new Error('Could not seed the fixture device chain.');
	return { owner, receiver, keys, genesis };
}
