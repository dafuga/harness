// @harness-uid u_bl6xl2h4a3
import type { TrackerRunReceipt } from '../../agents-providers/TrackerDispatcherService.types';
import type { TrackerOperation } from '../../../repositories/projects-sessions/TrackerOperationRepository.types';
import { sanitizeTrackerText } from '../../../utils/projects-sessions/sanitizeTrackerText';
import type { TrackerStallEvent } from './trackerStallRetros.types';

const incidentField = 'session_stall';
export const stallAlertKind = 'session-stall';
export const stallAlertWake = 'tracker_stall_alert_wake';
const plannedEnds =
	/^(?:launch cancelled|automatic launch (?:no longer permitted|paused)|stopped by operator|item (?:deleted|inactive|missing)|linked source closed|managed tmux session ended for context handoff|handed off at the context limit)/i;

/** Journal host observations with the same replication and retry semantics as the item. */
export function trackerStallFields(
	kind: string,
	reason: string,
	identity: string,
	awaitingAnswer = false
) {
	const event = {
		kind,
		reason: sanitizeTrackerText(reason).slice(0, 1000),
		identity,
		...(awaitingAnswer && { awaitingAnswer: true })
	};
	return { [incidentField]: event };
}

export function trackerTerminalStall(run: TrackerRunReceipt, awaitingAnswer = false) {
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
			String(run.id),
			awaitingAnswer && outcome === 'blocked'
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

function hasValidHold(value: object) {
	return !('awaitingAnswer' in value) || value.awaitingAnswer === true;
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
		value.identity.length <= 200 &&
		hasValidHold(value)
	);
}
