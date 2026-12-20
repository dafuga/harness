// @harness-uid u_bl6xl2h4a3
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import { liveLaunchRun } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchCommit';
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import { isTrackerAwaitingAnswer } from '../../../utils/projects-sessions/isTrackerAwaitingAnswer';
import { trackerReviewer } from '../../../utils/projects-sessions/trackerReviewer';
import { describeTrackerScheduleHold } from '../../../utils/projects-sessions/trackerScheduleHold';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { dependencyWaitFor } from './trackerDependencyWaits';
import type { TrackerDependencyWait, TrackerDependencyWaitItem } from './trackerDependencyWaits';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';

export const approvalReleasedAlertKind = 'approval-released';

interface TrackerApproval {
	answered_at: string;
	answered_by: string | null;
	actor: string | null;
}

/**
 * The decision Daniel or Chief of Staff recorded on the upstream since the wait began. The
 * journal names who wrote it: `answered_by` says "daniel" whenever a session leaves it out.
 */
export function readTrackerApproval(
	database: SqliteDatabase,
	{ upstreamId, approvalSince }: TrackerDependencyWait
): TrackerApproval | undefined {
	if (!upstreamId || !approvalSince) return undefined;
	const row = database
		.prepare(
			`SELECT i.answered_at, i.answered_by, o.actor FROM items i
			LEFT JOIN ops o ON o.hlc = json_extract(i.clocks, '$.answered_at') AND o.item_id = i.id
			WHERE i.id = ? AND i.answer IS NOT NULL AND i.answered_at IS NOT NULL`
		)
		.get(upstreamId) as TrackerApproval | undefined;
	if (!row || Date.parse(row.answered_at) < Date.parse(approvalSince)) return undefined;
	return isDecision(row) ? row : undefined;
}

/** The Hub sends Daniel's taps without an actor; every Tracker command names one. */
function isDecision({ actor, answered_by }: TrackerApproval): boolean {
	return actor === null ? answered_by === 'Daniel via Hub' : trackerReviewer(actor) !== null;
}

/**
 * Prompt the owner once per recorded decision. The answer can also ask for changes, so the item
 * stays blocked and nothing launches until the owner has read it.
 */
export function sweepApprovalWaits(store: TrackerPersistenceService, now = store.now()): void {
	const rows = store.database
		.prepare(
			`SELECT id, blocked_on, blocked_owner, blocked_approval, owner FROM items
			WHERE deleted = 0 AND title IS NOT NULL AND status = 'blocked' AND blocked_approval IS NOT NULL`
		)
		.all() as unknown as TrackerDependencyWaitItem[];
	for (const row of rows) {
		const wait = dependencyWaitFor(store.database, row);
		const approval = wait && readTrackerApproval(store.database, wait);
		if (approval) promptOwner(store, row.id, { wait, approval, now });
	}
}

function promptOwner(
	store: TrackerPersistenceService,
	itemId: string,
	{ wait, approval, now }: { wait: TrackerDependencyWait; approval: TrackerApproval; now: number }
): void {
	const upstream = String(wait.upstreamId).slice(0, 6);
	const identity = `${wait.upstreamId}:${approval.answered_at}`;
	const decider = trackerReviewer(approval.actor) === 'chief' ? 'Chief of Staff' : 'Daniel';
	const seenKey = `approval_prompted:${itemId}`;
	// Acknowledging an alert removes it, so the prompt keeps its own receipt.
	if (store.getMeta(seenKey) === identity) return;
	recordWatchdogAlert(
		store,
		{
			itemId,
			kind: approvalReleasedAlertKind,
			reason:
				`${decider} recorded a decision on ${upstream}. Owner: ${wait.owner ?? 'Chief of Staff'}. ` +
				`Read it on ${upstream}, then unblock ${itemId.slice(0, 6)} if it approves the work. ` +
				`Nothing was launched.${remainingHolds(store, itemId, now)}`,
			identity,
			persist: () => store.writeMeta({ [seenKey]: identity })
		},
		now
	);
}

/** What still stands in the way of a launch, so the owner does not start a second run. */
function remainingHolds(store: TrackerPersistenceService, itemId: string, now: number): string {
	const item = new TrackerItemReadRepository(store.database, store.now).getStored(itemId);
	const live = new TrackerRunReadRepository(store.database, store.node)
		.list({ itemId })
		.find((run) => liveLaunchRun(run, store.node, now));
	const holds = [
		live && `Run #${live.id} is still live; do not launch another.`,
		item.schedule_hold && `It is still held: ${describeTrackerScheduleHold(item.schedule_hold)}.`,
		isTrackerAwaitingAnswer(item) && 'It also has a question waiting for an answer.'
	].filter(Boolean);
	return holds.length ? ` ${holds.join(' ')}` : '';
}
