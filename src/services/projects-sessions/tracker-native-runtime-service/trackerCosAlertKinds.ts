// @harness-uid u_bl6xl2h4a3
import { urgentWorkstreamAlertKind } from '../../../utils/projects-sessions/trackerWorkstream';
import { urgentQueueAlertKind } from './trackerHostWatchdogAlerts';
import { abandonedRunAlertKind } from './trackerWatchAbandonedRuns';

import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';
import { relayDownAlertKind } from './trackerRelayHealth';
import { trackerCosInboxKinds } from './trackerCosInbox';

export const staleDispatchHeartbeatKind = 'stale-dispatch-heartbeat';

/** @pure A held ask waiting for Chief of Staff to answer or release it. */
export function isChiefReviewAlert(kind: string): boolean {
	return (
		kind === 'chief-review' || kind === 'chief-only-review' || kind === 'chief-review-emergency'
	);
}

/** @pure Priority operational, outage and security alerts. */
export function isOutageAlert(kind: string): boolean {
	return (
		kind === urgentQueueAlertKind ||
		kind === abandonedRunAlertKind ||
		kind === urgentWorkstreamAlertKind ||
		isRunInterventionAlert(kind) ||
		kind === 'chief-review-emergency' ||
		kind === staleDispatchHeartbeatKind ||
		kind === relayDownAlertKind ||
		trackerCosInboxKinds.has(kind) ||
		kind.startsWith('credential exposure')
	);
}

/** @pure Explicit decision cues in the CoS inbox get a separate, higher-priority batch. */
export function isCosQuestion({ kind, reason }: TrackerWatchdogAlert): boolean {
	return (
		kind === 'chief-review' ||
		kind === 'chief-review-emergency' ||
		kind === 'flag-refused' ||
		(trackerCosInboxKinds.has(kind) &&
			/\b(?:need your (?:call|decision)|please decide|options\s*(?:[:(]|[A-D](?:[\s/),:]|$)))/i.test(
				reason
			))
	);
}

/** @pure A live run is stalled or could not receive a message. */
export function isRunInterventionAlert(kind: string) {
	return kind === 'run-stall' || kind === 'answer-delivery' || kind === 'pane-delivery';
}
