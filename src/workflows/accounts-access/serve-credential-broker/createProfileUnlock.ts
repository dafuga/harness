// @harness-uid u_ydbpwntlfp
import type { PrivateBrowserPhoneRoutes } from '../../../services/execution-runtimes/PrivateBrowserPhoneService.types';
import { PrivateBrowserUnlockService } from '../../../services/execution-runtimes/PrivateBrowserUnlockService';
import type {
	PrivateBrowserExecutorOptions,
	PrivateBrowserTrust
} from '../serveCredentialBroker.types';

/**
 * Puts the locked profile's unlock in front of private entry on the same phone routes. The phone
 * polls one address: it is offered the unlock while the profile waits, and private entry after.
 */
export function createProfileUnlock(
	options: Pick<PrivateBrowserExecutorOptions, 'container' | 'agent'>,
	trust: Pick<PrivateBrowserTrust, 'devices' | 'signOffer'>,
	entry: PrivateBrowserPhoneRoutes,
	opened: () => Promise<void>
): { profile?: PrivateBrowserUnlockService; delivery: PrivateBrowserPhoneRoutes } {
	const { container, agent } = options;
	if (!container) return { delivery: entry };
	const { deviceId } = agent;
	const profile = new PrivateBrowserUnlockService({ ...trust, container, deviceId });
	const delivery: PrivateBrowserPhoneRoutes = {
		challenge: async (proof) => (await profile.challenge(proof)) ?? entry.challenge(proof),
		signedOffer: async (proof) => (await profile.offer(proof)) ?? entry.signedOffer(proof),
		submit: async (proof) => {
			const answer = await profile.submit(proof);
			if (answer === 'completed') await opened();
			return answer ?? entry.submit(proof);
		},
		grantViewer: (proof) => entry.grantViewer(proof)
	};
	return { profile, delivery };
}
