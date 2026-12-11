// @harness-uid u_rklhkkoguk
// @harness-uid u_relayhealth4
import { trackerRelayHealth } from './trackerRelayHealth';
import type { TrackerRelayConfig } from './trackerRelayHealth.types';
import { trackerRelayPort } from './trackerRelayPort';

/** Relay monitor for the configured relays, or nothing when none are configured. */
export function trackerRelayHealthFor(
	relays: readonly TrackerRelayConfig[] | undefined,
	now: () => number
) {
	return relays?.length ? trackerRelayHealth(relays, trackerRelayPort(), now) : undefined;
}
