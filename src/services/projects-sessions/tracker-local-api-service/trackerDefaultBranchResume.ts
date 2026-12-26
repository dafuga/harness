// @harness-uid u_g7kdpz7bel
import { requiresArtifactReceipt } from '../../../utils/projects-sessions/trackerBlockedWait';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { trackerTimeZone } from '../../../utils/projects-sessions/normalizeTrackerDue';
import { trackerUnattendedHold } from '../../../utils/projects-sessions/trackerUnattendedHold';
import { isDueNow } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import { recordWatchdogAlert } from '../tracker-native-runtime-service/trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from '../tracker-native-runtime-service/trackerHostWatchdogState';
import type {
	DefaultBranchAffectedItem,
	DefaultBranchEscalationRecord,
	DefaultBranchFailureDeps,
	DefaultBranchResumeEvaluation
} from './trackerDefaultBranchFailure.types';

const metaKey = 'default_branch_check_failures';
const explicitHoldPattern = /\b(?:stop|do not resume|on hold|paused)\b/i;
const dependencyRefPattern = /\bwaiting on (?:item )?([a-z0-9]{6,10})\b/i;

/** Read all tracked default-branch check failure escalations from Tracker metadata. */
export function readDefaultBranchEscalations(
	deps: Pick<DefaultBranchFailureDeps, 'store'>
): Record<string, DefaultBranchEscalationRecord> {
	const raw = deps.store.getMeta(metaKey);
	if (!raw) return {};
	try {
		return JSON.parse(raw) as Record<string, DefaultBranchEscalationRecord>;
	} catch {
		return {};
	}
}

export function writeDefaultBranchEscalations(
	deps: Pick<DefaultBranchFailureDeps, 'store'>,
	all: Record<string, DefaultBranchEscalationRecord>
): void {
	deps.store.writeMeta({ [metaKey]: JSON.stringify(all) });
}

export function recordDefaultBranchFailureAlert(
	deps: DefaultBranchFailureDeps,
	record: DefaultBranchEscalationRecord,
	ctx: { itemId: string; pr?: number; requestId: string; now: number }
): void {
	const shortBlocker = record.blockerId.slice(0, 6);
	const prLabel = ctx.pr ? `#${ctx.pr}` : 'none';
	recordWatchdogAlert(
		deps.store,
		{
			itemId: ctx.itemId,
			kind: 'cos-message',
			key: `default-branch-failure:${record.key}`,
			identity: `default-branch-failure:${record.key}`,
			reason: `Default-branch check failure confirmed: check ${record.checkId} on base ${record.base} (PR ${prLabel}, owner ${record.owner}, request ${ctx.requestId}). Linked blocker: ${shortBlocker} (${record.blockerId}).`,
			localOnly: true
		},
		ctx.now
	);
}

export function clearDefaultBranchFailureAlert(deps: DefaultBranchFailureDeps, key: string): void {
	const alerts = readWatchdogAlerts(deps.store);
	const alertKey = `default-branch-failure:${key}`;
	if (!(alertKey in alerts)) return;
	delete alerts[alertKey];
	deps.store.writeMeta({ watchdog_alerts: JSON.stringify(alerts) });
}

/** Evaluate whether an affected item is eligible to resume once, honoring holds, approvals and active runs. */
export function evaluateDefaultBranchResume(
	deps: DefaultBranchFailureDeps,
	record: DefaultBranchEscalationRecord,
	affected: DefaultBranchAffectedItem,
	now: number
): DefaultBranchResumeEvaluation {
	const base = record.fixedProof?.base ?? record.base;
	const requestId = record.fixedProof?.requestId ?? affected.requestId;
	if (affected.resumeSurfacedAt !== undefined) {
		return {
			itemId: affected.itemId,
			blockerId: record.blockerId,
			checkId: record.checkId,
			status: 'already-surfaced'
		};
	}
	const item = safeGetItem(deps, affected.itemId);
	const holdReason = item
		? resumeHoldReason(deps, item, record.blockerId, now)
		: 'item is missing or deleted';
	if (holdReason) {
		affected.lastHoldReason = holdReason;
		return {
			itemId: affected.itemId,
			blockerId: record.blockerId,
			checkId: record.checkId,
			status: 'held',
			reason: holdReason
		};
	}
	affected.resumeSurfacedAt = now;
	affected.resumeProofBase = base;
	affected.lastHoldReason = undefined;
	const shortItem = item!.id.slice(0, 6);
	const shortBlocker = record.blockerId.slice(0, 6);
	recordWatchdogAlert(
		deps.store,
		{
			itemId: item!.id,
			kind: 'cos-message',
			key: `default-branch-resume:${record.key}:${item!.id}`,
			identity: `default-branch-resume:${record.key}:${item!.id}:${base}`,
			reason: `Eligible to resume [${shortItem}] once: default-branch check ${record.checkId} passed on ${base} (request ${requestId}, blocker ${shortBlocker}).`
		},
		now
	);
	return {
		itemId: item!.id,
		blockerId: record.blockerId,
		checkId: record.checkId,
		status: 'surfaced'
	};
}

function resumeHoldReason(
	deps: DefaultBranchFailureDeps,
	item: TrackerItem,
	blockerId: string,
	now: number
): string | null {
	return (
		inactiveItemHold(item) ??
		activeRunHold(deps, item.id) ??
		approvalHold(deps, item) ??
		scheduleAndStateHold(item, now, deps.timeZone ?? trackerTimeZone) ??
		otherBlockerHold(item, blockerId) ??
		trackerUnattendedHold({ title: item.title ?? '', owner: item.owner, agent: item.agent })
	);
}

function inactiveItemHold(item: TrackerItem): string | null {
	if (item.deleted) return 'item is deleted';
	if (item.status === 'done' || item.status === 'ignored') return `item is ${item.status}`;
	return null;
}

function activeRunHold(deps: DefaultBranchFailureDeps, itemId: string): string | null {
	const runs = deps.runs ?? new TrackerRunReadRepository(deps.store.database, deps.store.node);
	const live = runs.list({ itemId }).find(({ state }) => state !== 'finished');
	return live ? `active run #${live.id} (${live.state})` : null;
}

function approvalHold(deps: DefaultBranchFailureDeps, item: TrackerItem): string | null {
	if (item.needs_daniel && !item.resolved) return 'awaiting Daniel approval';
	if (item.review_status) return item.review_status;
	const row = deps.store.database
		.prepare('SELECT chief_review FROM items WHERE id = ?')
		.get(item.id) as { chief_review: string | null } | undefined;
	return row?.chief_review ? 'awaiting Chief of Staff approval' : null;
}

function scheduleAndStateHold(item: TrackerItem, now: number, timeZone: string): string | null {
	if (item.schedule_off) return item.schedule_hold?.reason ?? 'schedule hold';
	if (item.parked_until && Date.parse(item.parked_until) > now) return 'item is parked';
	if (item.start && !isDueNow(item.start, timeZone, now)) return 'start date is in the future';
	return null;
}

function otherBlockerHold(item: TrackerItem, blockerId: string): string | null {
	if (item.status !== 'blocked' || !item.blocked_reason) return null;
	if (requiresArtifactReceipt(item.blocked_reason)) return 'waiting for artifact confirmation';
	if (explicitHoldPattern.test(item.blocked_reason)) return `explicit hold: ${item.blocked_reason}`;
	const ref = dependencyRefPattern.exec(item.blocked_reason)?.[1]?.toLowerCase();
	if (ref && !blockerId.toLowerCase().startsWith(ref))
		return `waiting on another dependency (${ref})`;
	return null;
}

function safeGetItem(deps: DefaultBranchFailureDeps, itemId: string): TrackerItem | undefined {
	try {
		return deps.items.get(itemId);
	} catch {
		return undefined;
	}
}
