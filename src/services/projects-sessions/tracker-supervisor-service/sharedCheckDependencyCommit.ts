// @harness-uid u_46eur7qage
import { randomUUID } from 'node:crypto';
import { readChiefReview } from '../../../repositories/projects-sessions/tracker-operation-repository/chiefReviewFields';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import {
	describeTrackerScheduleHold,
	trackerScheduleHold
} from '../../../utils/projects-sessions/trackerScheduleHold';
import { trackerFlagBlocksRecovery } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { recordWatchdogAlert } from '../tracker-native-runtime-service/trackerHostWatchdogAlerts';
import type {
	SharedCheckBlockedItemRow,
	SharedCheckChainNode,
	SharedCheckDependencyRecord,
	SharedCheckRecheckOutcome
} from './sharedCheckDependencyRecheck.types';
import { formatUpstream, hasRecordedWakeup } from './sharedCheckDependencyStore';

const blockedItemSql = `SELECT id, status, blocked_reason, kind, every, schedule_never, schedule_off,
	schedule_hold_reason, parked_until, needs_daniel, resolved, question, chief_review, auto,
	launch_target, computer, clocks, created_at, updated_at
	FROM items WHERE id = ? AND deleted = 0`;

export function commitSharedCheckResumeOrHold(
	store: TrackerPersistenceService,
	record: SharedCheckDependencyRecord,
	ctx: {
		mainSha: string;
		mergeCommitOid: string | null;
		wakeupKey: string;
		at: number;
		autoLaunchPaused: boolean;
	}
): SharedCheckRecheckOutcome {
	const runs = new TrackerRunReadRepository(store.database, store.node);
	return store.commitLocal<SharedCheckRecheckOutcome>(() => {
		if (hasRecordedWakeup(store.database, record.item_id, ctx.wakeupKey)) {
			return dedupResult(record.item_id, ctx, 'wakeup already committed');
		}
		const row = store.database.prepare(blockedItemSql).get(record.item_id) as
			| SharedCheckBlockedItemRow
			| undefined;
		if (row?.status !== 'blocked') {
			return dedupResult(record.item_id, ctx, 'dependent item is no longer blocked');
		}
		const hold = evaluateResumeHold(row, runs, ctx.at, ctx.autoLaunchPaused);
		return hold
			? recordHeldOutcome(store, record, { ...ctx, hold })
			: recordResumedOutcome(store, record, row, ctx);
	});
}

function dedupResult(
	itemId: string,
	ctx: { mainSha: string; wakeupKey: string },
	reason: string
): { result: SharedCheckRecheckOutcome } {
	return {
		result: {
			itemId,
			action: 'deduplicated',
			mainSha: ctx.mainSha,
			wakeupKey: ctx.wakeupKey,
			reason
		}
	};
}

function recordWakeupAndState(
	store: TrackerPersistenceService,
	record: SharedCheckDependencyRecord,
	ctx: {
		state: 'held' | 'resumed';
		mainSha: string;
		wakeupKey: string;
		at: number;
		hold: string | null;
	}
) {
	store.database
		.prepare(
			`INSERT OR IGNORE INTO tracker_shared_check_wakeups(item_id, wakeup_key, outcome, recorded_at)
			VALUES (?, ?, ?, ?)`
		)
		.run(record.item_id, ctx.wakeupKey, ctx.state, ctx.at);
	store.database
		.prepare(
			`UPDATE tracker_shared_check_dependencies
			SET state = ?, last_wakeup_key = ?, last_recheck_main = ?,
				last_recheck_status = 'passed', held_reason = ?, updated_at = ?
			WHERE item_id = ?`
		)
		.run(ctx.state, ctx.wakeupKey, ctx.mainSha, ctx.hold, ctx.at, record.item_id);
}

function recordHeldOutcome(
	store: TrackerPersistenceService,
	record: SharedCheckDependencyRecord,
	ctx: { mainSha: string; wakeupKey: string; at: number; hold: string }
) {
	recordWakeupAndState(store, record, { ...ctx, state: 'held', hold: ctx.hold });
	return {
		result: {
			itemId: record.item_id,
			action: 'held' as const,
			mainSha: ctx.mainSha,
			wakeupKey: ctx.wakeupKey,
			reason: ctx.hold
		},
		operation: {
			itemId: record.item_id,
			fields: {
				'note+': `Shared-check dependency landed on ${record.base_branch} (${ctx.mainSha}); PR #${record.pr} resume held: ${ctx.hold}.`
			}
		}
	};
}

function recordResumedOutcome(
	store: TrackerPersistenceService,
	record: SharedCheckDependencyRecord,
	row: SharedCheckBlockedItemRow,
	ctx: { mainSha: string; mergeCommitOid: string | null; wakeupKey: string; at: number }
) {
	recordWakeupAndState(store, record, { ...ctx, state: 'resumed', hold: null });
	const upstream = formatUpstream(record.upstream_item_id, record.upstream_pr);
	const candidate = record.head ? `PR #${record.pr} (${record.head})` : `PR #${record.pr}`;
	return {
		result: {
			itemId: record.item_id,
			action: 'resumed' as const,
			mainSha: ctx.mainSha,
			wakeupKey: ctx.wakeupKey,
			reason: `resumed ${candidate} after ${upstream} reached ${record.base_branch}`
		},
		operation: {
			itemId: record.item_id,
			fields: {
				status: 'in_progress',
				blocked_reason: null,
				auto: randomUUID(),
				launch_source: 'automatic',
				launch_target: row.launch_target ?? row.computer,
				launch_pick: null,
				'note+': `unblocked: upstream ${upstream} verified on ${record.base_branch} (${ctx.mainSha}); fresh main recheck passed; resuming existing ${candidate} (owner: ${record.owner}).`
			}
		}
	};
}

export function evaluateResumeHold(
	row: SharedCheckBlockedItemRow,
	runs: TrackerRunReadRepository,
	now: number,
	autoLaunchPaused: boolean
): string | null {
	const live = runs.list({ itemId: row.id }).find((run) => run.state !== 'finished');
	if (live) return `live run #${live.id} (${live.state}) is active`;
	return evaluateApprovalHold(row) ?? evaluateOperatorHold(row, now, autoLaunchPaused);
}

function evaluateApprovalHold(row: SharedCheckBlockedItemRow): string | null {
	if (row.needs_daniel === 1 && row.resolved !== 1) return 'approval gate: waiting on Daniel';
	const review = readChiefReview(row.chief_review);
	if (review && review.mode !== 'approved') return 'approval gate: awaiting Chief of Staff review';
	if (row.needs_daniel === 1 && trackerFlagBlocksRecovery(row.question))
		return 'approval gate: blocking flag active';
	return null;
}

function evaluateOperatorHold(
	row: SharedCheckBlockedItemRow,
	now: number,
	autoLaunchPaused: boolean
): string | null {
	if (autoLaunchPaused) return 'operator hold: automatic launch paused';
	const scheduleHold = trackerScheduleHold(row, now);
	if (scheduleHold) return `operator hold: ${describeTrackerScheduleHold(scheduleHold)}`;
	const parkedUntil =
		typeof row.parked_until === 'number' ? row.parked_until : Date.parse(row.parked_until ?? '');
	if (parkedUntil > now) return 'operator hold: item is parked';
	if ((row.kind && row.kind !== 'task') || row.every)
		return 'operator hold: item is not an automatic task';
	return null;
}

export function surfaceLeafToCos(
	store: TrackerPersistenceService,
	record: SharedCheckDependencyRecord,
	ctx: {
		chain: SharedCheckChainNode[];
		leafId: string | null;
		pullState: string | null;
		at: number;
	}
): void {
	const chainLabel = ctx.chain
		.map((node) => `${node.itemId.slice(0, 6)}${node.pr ? `/#${node.pr}` : ''}`)
		.join(' -> ');
	const leafShort = ctx.leafId
		? ctx.leafId.slice(0, 6)
		: formatUpstream(record.upstream_item_id, record.upstream_pr);
	const identity = `${record.item_id}:${chainLabel}:${ctx.pullState ?? 'item'}`;
	recordWatchdogAlert(
		store,
		{
			itemId: record.item_id,
			kind: 'shared-check-dependency',
			identity,
			reason: `PR #${record.pr} blocked on shared-check chain ${chainLabel}; leaf blocker is ${leafShort} (owner: ${record.owner}).`,
			localOnly: true
		},
		ctx.at
	);
}
