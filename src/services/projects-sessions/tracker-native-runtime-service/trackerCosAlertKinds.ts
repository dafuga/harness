// @harness-uid u_bl6xl2h4a3
import { urgentWorkstreamAlertKind } from '../../../utils/projects-sessions/trackerWorkstream';
import { urgentQueueAlertKind } from './trackerHostWatchdogAlerts';

import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';
import { trackerCosInboxKinds } from './trackerCosInbox';

export const staleDispatchHeartbeatKind = 'stale-dispatch-heartbeat';
export const urgentAlertKind = 'urgent-alert';

const timeCriticalPattern =
	/\b(?:approval (?:is )?live|live (?:on iphone|approval|phone approval)|face id approval|expires in \d+\s*(?:s|sec|second|m|min|minute)s?|time[- ]critical)\b/i;

/** @pure Time-critical alerts (live phone approvals or --urgent) bypass batched watchdog delays. */
export function isTimeCriticalAlert(alert: TrackerWatchdogAlert): boolean {
	return (
		alert.kind === urgentAlertKind ||
		(trackerCosInboxKinds.has(alert.kind) && timeCriticalPattern.test(alert.reason))
	);
}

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
		kind === urgentWorkstreamAlertKind ||
		kind === 'chief-review-emergency' ||
		kind === staleDispatchHeartbeatKind ||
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
