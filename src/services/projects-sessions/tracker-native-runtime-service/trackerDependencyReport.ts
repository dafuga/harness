// @harness-uid u_bl6xl2h4a3
import {
	artifactHandoff,
	requiresArtifactReceipt
} from '../../../utils/projects-sessions/trackerBlockedWait';
import { isTrackerBlockedOnDaniel } from '../../../utils/projects-sessions/isTrackerBlockedOnDaniel';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import type {
	TrackerDependencyEvaluation,
	TrackerDependencyWait,
	TrackerDependencyWaitItem
} from './trackerDependencyWaits';
import type { DependencyReportRoute } from './trackerDependencyReport.types';

export type { DependencyReportRoute };

export const dependencyWaitAlertKind = 'dependency-wait';

const standaloneWait = /^waiting on (?:item )?([a-z0-9]{6,10})[.!]?$/i;
const embeddedWait = /\bwaiting on (?:item )?([a-z0-9]{6,10})\b/i;

/**
 * Route a stall report by its explicit dependency ref. A ref the item no longer carries
 * (released or superseded before the run-exit report was processed) stays silent: the
 * report's own reason is the surviving hold intent.
 */
export function dependencyReportRoute(
	item: TrackerDependencyWaitItem,
	wait: TrackerDependencyWait | undefined,
	eventReason?: string
): DependencyReportRoute | undefined {
	const itemRef = explicitItemRef(item, wait);
	const ref = itemRef ?? (eventReason ? eventDependencyRef(eventReason) : undefined);
	if (!ref) return undefined;
	if (silentRoute(item, itemRef, ref, eventReason)) return { kind: 'silent' };
	if (!wait?.upstreamId) return { kind: 'unresolved', ref };
	return { kind: 'wait', wait };
}

function silentRoute(
	item: TrackerDependencyWaitItem,
	itemRef: string | undefined,
	ref: string,
	eventReason?: string
): boolean {
	if (item.status && item.status !== 'blocked') return true;
	if (itemRef !== ref) return true;
	return isTrackerBlockedOnDaniel(item.blocked_reason ?? eventReason);
}

/**
 * The item's explicit dependency ref: a structured `blocked_on`, a resolved leading ref, or
 * a leading ref that is standalone or carries a digit. Plain prose after `waiting on` (a
 * named person, `shared check`, a release) is not an explicit item ref.
 */
function explicitItemRef(
	item: TrackerDependencyWaitItem,
	wait: TrackerDependencyWait | undefined
): string | undefined {
	if (!wait) return undefined;
	if (item.blocked_on?.trim() || wait.upstreamId) return wait.ref;
	if (standaloneWait.test(item.blocked_reason?.trim() ?? '')) return wait.ref;
	return /\d/.test(wait.ref) ? wait.ref : undefined;
}

/** An explicit dependency ref carried only by a stall report's reason (see above). */
function eventDependencyRef(reason: string): string | undefined {
	const trimmed = reason.trim();
	const standalone = standaloneWait.exec(trimmed)?.[1];
	if (standalone) return standalone.toLowerCase();
	const embedded = embeddedWait.exec(trimmed)?.[1];
	return embedded && /\d/.test(embedded) ? embedded.toLowerCase() : undefined;
}

/** Route an explicit wait on a missing upstream to its accountable owner, once per ref. */
export function alertUnresolvedDependencyWait(
	store: TrackerPersistenceService,
	item: TrackerDependencyWaitItem,
	ref: string,
	now: number
): void {
	const owner =
		[item.blocked_owner?.trim(), item.owner?.trim(), 'Chief of Staff'].find(Boolean) ??
		'Chief of Staff';
	recordWatchdogAlert(
		store,
		{
			itemId: item.id,
			kind: dependencyWaitAlertKind,
			key: `${item.id}:${dependencyWaitAlertKind}`,
			reason:
				`Dependency wait on ${ref} is unresolved: no tracker item matches ${ref}. ` +
				`Owner: ${owner}. Item ${item.id.slice(0, 6)} stays blocked; fix the blocker ` +
				'ref or check the upstream item, then update the blocker or relaunch the owner.',
			identity: `${ref}:unresolved`
		},
		now
	);
}

/** Route a multi-dependency block without per-dependency structured waits to its owner, once per reason. */
export function alertBatchDependencyWait(
	store: TrackerPersistenceService,
	item: TrackerDependencyWaitItem,
	now: number
): void {
	const owner =
		[item.blocked_owner?.trim(), item.owner?.trim(), 'Chief of Staff'].find(Boolean) ??
		'Chief of Staff';
	const short = item.id.slice(0, 6);
	recordWatchdogAlert(
		store,
		{
			itemId: item.id,
			kind: dependencyWaitAlertKind,
			key: `${item.id}:${dependencyWaitAlertKind}-batch`,
			reason:
				`Blocked batch names several dependencies without a structured owner and recheck per dependency: ${item.blocked_reason}. ` +
				`Owner: ${owner}. Give each dependency its own structured wait with tracker block ${short} --on <item> --owner <name> --recheck <ISO>, ` +
				`so one cleared dependency releases its work while the others stay blocked; item ${short} stays blocked until then.`,
			identity: `batch:${item.blocked_reason}`
		},
		now
	);
}

const seenRunKey = (itemId: string) => `dependency_wait_seen:${itemId}`;

/** Surface exactly one actionable watchdog alert for a missed, stale, failed or pending wait. */
export function alertDependencyWait(
	store: TrackerPersistenceService,
	itemId: string,
	evaluation: TrackerDependencyEvaluation,
	now: number
): void {
	const { wait, upstream, latestFinished } = evaluation;
	if (!upstream) return;
	const owner = wait.owner ?? 'Chief of Staff';
	const detail = dependencyWaitDetail(evaluation, now);
	const reason =
		`Dependency wait on ${upstream.id.slice(0, 6)} is ${evaluation.state}: ${detail}. ` +
		`Owner: ${owner}. Item ${itemId.slice(0, 6)} stays blocked; check the upstream item, ` +
		'then update the blocker or relaunch the owner.';
	const latestKey = latestFinished
		? `${latestFinished.node}:${latestFinished.id}:${latestFinished.outcome ?? 'finished'}`
		: 'none';
	recordWatchdogAlert(
		store,
		{
			itemId,
			kind: dependencyWaitAlertKind,
			key: `${itemId}:${dependencyWaitAlertKind}`,
			reason,
			identity: `${upstream.id}:${latestKey}:${wait.recheckAt ?? 'none'}:${evaluation.state}`
		},
		now
	);
}

function dependencyWaitDetail(evaluation: TrackerDependencyEvaluation, now: number): string {
	const { wait, latestFinished } = evaluation;
	const runLabel = latestFinished
		? `latest run #${latestFinished.id} on ${latestFinished.node} ended ${latestFinished.outcome ?? 'finished'}${latestFinished.failure_reason ? `: ${latestFinished.failure_reason}` : ''}`
		: 'no upstream run yet';
	if (evaluation.state === 'missed')
		return `recheck time ${new Date(wait.recheckAt ?? now).toISOString()} passed; ${wait.approvalSince ? 'no approval is recorded' : runLabel}`;
	return evaluation.state === 'failed' ? runLabel : `no live upstream run; ${runLabel}`;
}

/** Persist an upstream run exit on the waiting item, once per exited run. */
export function persistDependencyExit(
	store: TrackerPersistenceService,
	itemId: string,
	evaluation: TrackerDependencyEvaluation
): void {
	const { upstream, latestFinished } = evaluation;
	if (!upstream || !latestFinished) return;
	const seen = `${latestFinished.node}:${latestFinished.id}`;
	if (store.getMeta(seenRunKey(itemId)) === seen) return;
	const text =
		`dependency ${upstream.id.slice(0, 6)} run #${latestFinished.id} on ${latestFinished.node} ` +
		`exited ${latestFinished.outcome ?? 'finished'}` +
		(latestFinished.failure_reason ? `: ${latestFinished.failure_reason}` : '');
	store.appendLocal({ itemId, fields: { 'note+': text } }, () =>
		store.writeMeta({ [seenRunKey(itemId)]: seen })
	);
}

/** Upstream completion alone cannot satisfy an artifact checkpoint. */
export function alertMissedArtifactWait(
	store: TrackerPersistenceService,
	item: TrackerDependencyWaitItem,
	now: number
): boolean {
	const deadline = Date.parse(item.blocked_recheck_at ?? '');
	if (!(deadline <= now) || !requiresArtifactReceipt(item.blocked_reason)) return false;
	const ref = item.blocked_on ?? 'unspecified';
	const owner = item.blocked_owner || item.owner || 'unassigned';
	recordWatchdogAlert(
		store,
		{
			itemId: item.id,
			kind: dependencyWaitAlertKind,
			identity: `artifact:${ref}:${deadline}`,
			reason: `Artifact recheck missed at ${item.blocked_recheck_at}. Prerequisite: ${ref}. Owner: ${owner}. ${artifactHandoff}`
		},
		now
	);
	return true;
}
