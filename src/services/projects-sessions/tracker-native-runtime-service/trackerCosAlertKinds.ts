// @harness-uid u_bl6xl2h4a3
import { urgentQueueAlertKind } from './trackerHostWatchdogAlerts';

import { trackerCosInboxKinds } from './trackerCosInbox';

export const staleDispatchHeartbeatKind = 'stale-dispatch-heartbeat';

/** @pure A held ask waiting for Chief of Staff to answer or release it. */
export function isChiefReviewAlert(kind: string): boolean {
	return (
		kind === 'chief-review' || kind === 'chief-only-review' || kind === 'chief-review-emergency'
	);
}

/** @pure Outage and security alerts: sent first, and raised sooner when they cannot be sent. */
export function isOutageAlert(kind: string): boolean {
	return (
		kind === urgentQueueAlertKind ||
		kind === 'chief-review-emergency' ||
		kind === staleDispatchHeartbeatKind ||
		trackerCosInboxKinds.has(kind) ||
		kind.startsWith('credential exposure')
	);
}
