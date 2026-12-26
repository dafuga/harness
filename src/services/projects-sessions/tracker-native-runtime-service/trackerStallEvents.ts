// @harness-uid u_bl6xl2h4a3
import { createHash } from 'node:crypto';
import type { TrackerRunReceipt } from '../../agents-providers/TrackerDispatcherService.types';
import type { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type {
	TrackerOperation,
	TrackerSequencedOperation
} from '../../../repositories/projects-sessions/TrackerOperationRepository.types';
import { trackerClockMilliseconds } from '../../../utils/projects-sessions/nextTrackerClock';
import { sanitizeTrackerText } from '../../../utils/projects-sessions/sanitizeTrackerText';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from './trackerHostWatchdogState';
import type { TrackerStallEvent } from './trackerStallRetros.types';

const incidentField = 'session_stall';
const deliveryAlertField = 'pane_delivery_alert';
const deliveryDedupeMs = 60 * 60_000;
export const stallAlertKind = 'session-stall';
export const stallAlertWake = 'tracker_stall_alert_wake';
const plannedEnds =
	/^(?:launch cancelled|automatic launch (?:no longer permitted|paused)|stopped by operator|item (?:deleted|inactive|missing)|linked source closed|managed tmux session ended for context handoff|handed off at the context limit)/i;

export function isPlannedTrackerEnd(reason: string): boolean {
	return plannedEnds.test(reason.trim());
}

/** Journal host observations with the same replication and retry semantics as the item. */
export function trackerStallFields(kind: string, reason: string, identity: string) {
	const event = { kind, reason: sanitizeTrackerText(reason).slice(0, 1000), identity };
	return { [incidentField]: event };
}

export function watchdogAlertJournalFields(
	kind: string,
	reason: string,
	identity: string,
	session?: string | null
) {
	if (kind === 'overdue' && identity.endsWith(':recheck-missed')) return {};
	if (kind === 'pane-delivery' && session)
		return trackerPaneDeliveryFields(session, reason, identity);
	return kind === 'idle' || kind === 'overdue' ? trackerStallFields(kind, reason, identity) : {};
}

export function trackerPaneDeliveryFields(session: string, reason: string, identity: string) {
	return {
		[deliveryAlertField]: {
			session: sanitizeTrackerText(session).slice(0, 200),
			reason: sanitizeTrackerText(reason).slice(0, 1000),
			identity: sanitizeTrackerText(identity).slice(0, 200)
		}
	};
}

export function recordReplicatedPaneDeliveryAlert(
	store: TrackerPersistenceService,
	items: TrackerItemReadRepository,
	op: TrackerSequencedOperation,
	recordAlert: typeof recordWatchdogAlert
): boolean {
	const event = readPaneDeliveryAlert(op);
	if (!event) return false;
	if (op.node === store.node || !activeAlertItem(items, op.item_id)) return true;
	const now = store.now();
	const at = Math.min(trackerClockMilliseconds(op.hlc) || now, now);
	const key = `${op.item_id}:pane-delivery:${event.session}`;
	if (recentPaneDeliveryAlert(store, op.item_id, event.session, at)) return true;
	recordAlert(
		store,
		{
			itemId: op.item_id,
			kind: 'pane-delivery',
			key,
			host: op.node,
			session: event.session,
			identity: event.identity,
			reason: event.reason,
			localOnly: true
		},
		at
	);
	return true;
}

function readPaneDeliveryAlert(op: TrackerSequencedOperation) {
	const event = op.fields[deliveryAlertField];
	return event && typeof event === 'object' && isPaneDeliveryAlert(event) ? event : undefined;
}

function activeAlertItem(items: TrackerItemReadRepository, itemId: string) {
	const parent = items.getStored(itemId);
	return Boolean(
		parent.title && !parent.deleted && parent.status !== 'done' && parent.status !== 'ignored'
	);
}

function recentPaneDeliveryAlert(
	store: TrackerPersistenceService,
	itemId: string,
	session: string,
	at: number
) {
	const alerts = readWatchdogAlerts(store);
	const previous =
		alerts[`${itemId}:pane-delivery:${session}`] ?? alerts[`${itemId}:pane-delivery`];
	return previous?.session === session && Math.abs(at - previous.at) < deliveryDedupeMs;
}

function isPaneDeliveryAlert(
	value: object
): value is { session: string; reason: string; identity: string } {
	return (
		'session' in value &&
		typeof value.session === 'string' &&
		value.session.length > 0 &&
		value.session.length <= 200 &&
		'reason' in value &&
		typeof value.reason === 'string' &&
		value.reason.length <= 1000 &&
		'identity' in value &&
		typeof value.identity === 'string' &&
		value.identity.length <= 200
	);
}

export function trackerTerminalStall(run: TrackerRunReceipt) {
	const { outcome, failure_reason: reason } = run;
	if (reason && plannedEnds.test(reason)) return undefined;
	if (
		outcome === 'blocked' ||
		outcome === 'failed' ||
		outcome === 'abandoned' ||
		outcome === 'timed_out'
	)
		return trackerStallFields(
			outcome,
			reason ?? `Run ended ${outcome} without a reason`,
			String(run.id)
		);
	return undefined;
}

export function readTrackerStall(op: TrackerOperation): TrackerStallEvent | undefined {
	const event = op.fields[incidentField];
	if (event && typeof event === 'object' && isTrackerStall(event)) return event;
	const { status, blocked_reason: reason } = op.fields;
	if (status === 'blocked' && op.fields.created_at === undefined && typeof reason === 'string')
		return {
			kind: 'blocked',
			reason: sanitizeTrackerText(reason).slice(0, 1000),
			identity: op.op_id
		};
	return undefined;
}

/** Normalized cause identity: case, whitespace, and run numbers never split one cause. */
export function stallCause(kind: TrackerStallEvent['kind'], reason: string): string {
	if (kind === 'idle' || /idle at (?:the|its) composer/i.test(reason))
		return stallDigest('idle composer');
	return stallDigest(
		reason
			.toLowerCase()
			.replace(/\brun #\d+\b/g, 'run')
			.replace(/\s+/g, ' ')
	);
}

export function stallDigest(value: string): string {
	return createHash('sha256').update(value).digest('hex').slice(0, 24);
}

function isTrackerStall(value: object): value is TrackerStallEvent {
	return (
		'kind' in value &&
		typeof value.kind === 'string' &&
		['blocked', 'failed', 'abandoned', 'timed_out', 'idle', 'overdue'].includes(value.kind) &&
		'reason' in value &&
		typeof value.reason === 'string' &&
		value.reason.length <= 1000 &&
		'identity' in value &&
		typeof value.identity === 'string' &&
		value.identity.length <= 200
	);
}

export const landingBlockerKind = 'landing-blocker';

/** Consume both pre-factory land exit notes and current, bounded preflight reports. */
export function recordLandingBlocker(
	store: TrackerPersistenceService,
	items: TrackerItemReadRepository,
	op: TrackerSequencedOperation,
	recordAlert: typeof recordWatchdogAlert
) {
	const note = op.fields['note+'];
	if (typeof note !== 'string') return;
	const match =
		/^Tracker land #(\d+) exited 1: (Shared focused check entry point from tzd4cw is required before landing|obsolete shared-check prerequisite|invalid exact-check receipt|preflight refused)\.?(?: Local base ([a-f0-9]{40}|unknown) head ([a-f0-9]{40}|unknown))?$/i.exec(
			note.trim()
		);
	if (!match || !activeAlertItem(items, op.item_id)) return;
	const [, pr, detail, base = 'unknown', head = 'unknown'] = match;
	const obsolete = /tzd4cw|obsolete/i.test(detail);
	const receipt = detail.startsWith('invalid') ? 'invalid' : 'absent';
	const identity = `pr-${pr}:${base}:${head}:${receipt}:${obsolete}`;
	const reason =
		`Landing blocker PR #${pr}. Owner: Chief of Staff. Receipt ${receipt}. ` +
		(obsolete
			? 'Obsolete tzd4cw prerequisite. Update the landing tooling. '
			: 'Preflight refused. Inspect the candidate. ') +
		`Local base ${base} head ${head}. After repair run tracker land ${op.item_id} ${pr}.`;
	recordAlert(
		store,
		{
			itemId: op.item_id,
			kind: landingBlockerKind,
			host: op.node,
			identity,
			key: `${op.item_id}:${landingBlockerKind}:${identity}`,
			reason,
			persist: () => store.writeMeta({ [stallAlertWake]: op.op_id })
		},
		store.now()
	);
}
