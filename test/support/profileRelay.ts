import { randomBytes } from 'node:crypto';
import { VaultSealAdapter } from '../../src/adapters/accounts-access/VaultSealAdapter';
import { VaultDeviceRepository } from '../../src/repositories/accounts-access/VaultDeviceRepository';
import { privateBrowserPhonePaths as paths } from '../../src/services/execution-runtimes/PrivateBrowserPhoneService';
import { PrivateBrowserUnlockService } from '../../src/services/execution-runtimes/PrivateBrowserUnlockService';
import type { PrivateBrowserUnlockConfig } from '../../src/services/execution-runtimes/PrivateBrowserUnlockService.types';
import { syntheticPhone } from './protectedChromeUnlock';
import { protectedProfileContainer } from './protectedProfileContainer';
import { createTempDirectory } from './temporary';

/** The service alone, for what a well-behaved phone or container never sends. */
export async function profileRelay(
	name: string,
	overrides: Partial<PrivateBrowserUnlockConfig> = {},
	reopen = 0
) {
	const state = await createTempDirectory('pb-relay-', '/tmp');
	const phone = syntheticPhone();
	const browser = protectedProfileContainer(state, phone.origin, name, reopen);
	const signed: object[] = [];
	const service = new PrivateBrowserUnlockService({
		container: browser.container,
		devices: new VaultDeviceRepository([phone.device], phone.origin),
		deviceId: phone.device.id,
		signOffer: (_device, offer) => (signed.push(offer), 'synthetic-signature'),
		...overrides
	});
	const start = (path: string) =>
		phone.proof(paths.challenge, { path, expiresAt: Date.now() + 20_000 });
	return { service, phone, browser, signed, start };
}

/** A new profile accepts any key, so the test phone can seal its own. */
export async function approve({ service, phone, start }: Awaited<ReturnType<typeof profileRelay>>) {
	const first = (await service.challenge(start(paths.offer))) as { nonce: string };
	const { offer } = (await service.offer(phone.proof(paths.offer, {}, first.nonce))) as {
		offer: Record<'requestId' | 'runnerPublicKey', string>;
	};
	const { runnerPublicKey, ...scope } = offer;
	const next = (await service.challenge(start(paths.submit))) as { nonce: string };
	const key = Buffer.from(randomBytes(32).toString('base64url'));
	const sealed = new VaultSealAdapter().seal(runnerPublicKey, scope.requestId, key);
	return service.submit(phone.proof(paths.submit, { ...scope, sealed }, next.nonce));
}
