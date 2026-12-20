// @harness-uid u_bl6xl2h4a3
import { randomUUID } from 'node:crypto';
import { checkExecutionRoute } from '../../../utils/projects-sessions/checkExecutionContext';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import {
	checkHandoffAlertKind,
	ensureCheckHandoffSchema,
	handoffText
} from './trackerCheckHandoffs';
import type { CheckHandoffRecord } from './trackerCheckHandoffs.types';
import { trackerAlertAcknowledged } from './trackerCosAcknowledged';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from './trackerHostWatchdogState';
import { stallAlertWake } from './trackerStallEvents';

const handoffOwner = 'Chief of Staff';

export interface CheckHandoffSweepOutcome {
	itemId: string;
	action: 'waiting' | 'escalated' | 'acknowledged' | 'cleared';
}

/**
 * Keep handoffs owned after recording: clear silently once the item leaves blocked (or is
 * done), honor acknowledgement, and escalate exactly once past the recheck deadline.
 */
export function sweepCheckHandoffs(
	store: TrackerPersistenceService,
	now: number
): CheckHandoffSweepOutcome[] {
	ensureCheckHandoffSchema(store.database);
	const rows = store.database
		.prepare(
			`SELECT * FROM tracker_check_handoffs WHERE state IN ('active', 'escalated')
			ORDER BY created_at ASC, item_id ASC`
		)
		.all() as unknown as CheckHandoffRecord[];
	return rows.map((record) => sweepHandoff(store, record, now));
}

function sweepHandoff(
	store: TrackerPersistenceService,
	record: CheckHandoffRecord,
	now: number
): CheckHandoffSweepOutcome {
	const item = store.database
		.prepare('SELECT status, deleted FROM items WHERE id = ?')
		.get(record.item_id) as { status: string; deleted: number } | undefined;
	if (!item || item.deleted || item.status !== 'blocked') {
		setHandoffState(store, record, 'cleared', now);
		return { itemId: record.item_id, action: 'cleared' };
	}
	if (record.state === 'escalated' || now < record.recheck_at)
		return { itemId: record.item_id, action: 'waiting' };
	const alert = readWatchdogAlerts(store)[`${record.item_id}:${checkHandoffAlertKind}`];
	if (alert && trackerAlertAcknowledged(store, now)(alert)) {
		setHandoffState(store, record, 'acknowledged', now);
		return { itemId: record.item_id, action: 'acknowledged' };
	}
	recordWatchdogAlert(
		store,
		{
			itemId: record.item_id,
			kind: checkHandoffAlertKind,
			key: `${record.item_id}:${checkHandoffAlertKind}:deadline-missed:${record.last_alert_key ?? ''}`,
			reason:
				`Shared-check handoff deadline missed: no Chief of Staff acknowledgement by ` +
				`${new Date(record.recheck_at).toISOString()}. Owner: ${handoffOwner}. ` +
				`Route: ${checkExecutionRoute(record.kind)}. Handoff: ${handoffText(record).alertReason}`,
			identity: `${record.last_alert_key ?? record.item_id}:deadline-missed`,
			host: record.route_host,
			localOnly: true,
			persist: () => store.writeMeta({ [stallAlertWake]: randomUUID() })
		},
		now
	);
	setHandoffState(store, record, 'escalated', now);
	return { itemId: record.item_id, action: 'escalated' };
}

function setHandoffState(
	store: TrackerPersistenceService,
	record: CheckHandoffRecord,
	state: CheckHandoffRecord['state'],
	now: number
): void {
	store.database
		.prepare('UPDATE tracker_check_handoffs SET state = ?, updated_at = ? WHERE item_id = ?')
		.run(state, now, record.item_id);
}
