// @harness-uid u_gogktiobo6
import type { DeviceLoginIntent } from './trackerDeviceSignIn.types';

/** Retains narrowly scoped requests until the target has had a chance to poll. */
export function trackerDeviceLoginQueue(now: () => number) {
	const pending = new Map<string, DeviceLoginIntent>();
	function prune() {
		for (const [key, request] of pending) {
			if (Date.parse(request.expiresAt) <= now()) pending.delete(key);
		}
	}
	return {
		request(intent: DeviceLoginIntent): boolean {
			prune();
			if (Date.parse(intent.expiresAt) <= now() || pending.size >= 64) return false;
			const key = intent.node + ':' + intent.provider;
			if (!pending.has(key)) pending.set(key, intent);
			return true;
		},
		offers(node: string) {
			prune();
			return [...pending.values()].filter((entry) => entry.node === node);
		}
	};
}
