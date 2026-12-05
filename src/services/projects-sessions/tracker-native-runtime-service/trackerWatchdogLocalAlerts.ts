// @harness-uid u_bl6xl2h4a3
import type { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { trackerCosInboxKinds, trackerCosInboxRetention } from './trackerCosInbox';
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';
import { activeWatchdogItem, readWatchdogAlerts } from './trackerHostWatchdogState';
import { withSlotSummary } from './trackerSlotAlerts';
import { slotAlertKinds } from './trackerSlotInvariants';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';

const slotAlerts = new Set(['orphan', 'finished', ...slotAlertKinds]);
const recoveryFailures = new Set(['recovery-failed', 'handoff-failed']);
const sessionAlerts = new Set(['idle', 'context', 'overdue', 'startup']);

export function localWatchdogAlerts(
	store: TrackerPersistenceService,
	items: TrackerItemReadRepository,
	now: number,
	liveSessions: ReadonlySet<string>
) {
	const open = Object.values(readWatchdogAlerts(store)).filter(
		(alert) => unreadMessage(alert, now) || stillApplies(items, alert, liveSessions)
	);
	return open.map((alert) => withSlotSummary(store, alert));
}

/** A monitor may target a finished or missing item; its message must still be read. */
function unreadMessage({ kind, at }: TrackerWatchdogAlert, now: number) {
	return trackerCosInboxKinds.has(kind) && now - at < trackerCosInboxRetention;
}

function stillApplies(
	items: TrackerItemReadRepository,
	{ item_id, kind, session, identity }: TrackerWatchdogAlert,
	liveSessions: ReadonlySet<string>
) {
	// A leaked pane or idle run matters whatever its item says.
	if (slotAlerts.has(kind)) return true;
	const item = activeWatchdogItem(items, item_id);
	if (sessionAlerts.has(kind))
		return item?.status === 'in_progress' && liveSessions.has(String(session));
	const rotation = exposureRotationId(kind, identity);
	if (rotation) {
		// The scanner uses the first ten hex digits of its event hash as the rotation item ID.
		return Boolean(activeWatchdogItem(items, rotation));
	}
	if (recoveryFailures.has(kind))
		return item?.status === 'blocked' && item.blocked_reason?.startsWith('Tracker recovery:');
	return Boolean(item);
}

function exposureRotationId(kind: string, identity: string) {
	if (kind.startsWith('credential exposure:') && /^[a-f0-9]{64}:\d+$/.test(identity))
		return identity.slice(0, 10);
	return undefined;
}
