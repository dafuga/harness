// @harness-uid u_46eur7qage
import { randomUUID } from 'node:crypto';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import {
	alertDetachedCheck,
	updateDetachedCheckState
} from '../tracker-native-runtime-service/trackerDetachedCheckAlerts';
import { getDetachedCheck } from '../tracker-native-runtime-service/trackerDetachedChecks';
import { pendingReview } from '../tracker-native-runtime-service/trackerDetachedReview';
import type { DetachedCheckRecord } from '../tracker-native-runtime-service/trackerDetachedChecks.types';
import { evaluateResumeHold } from './sharedCheckDependencyCommit';
import type { DetachedCheckOutcome } from './detachedCheck.types';
import type { SharedCheckBlockedItemRow } from './sharedCheckDependencyRecheck.types';

const blockedItemSql = `SELECT id, status, blocked_reason, kind, every, schedule_never, schedule_off,
	schedule_hold_reason, parked_until, needs_daniel, resolved, question, chief_review, auto,
	launch_target, computer, clocks, created_at, updated_at
	FROM items WHERE id = ? AND deleted = 0`;

export function detachedWakeupKey(record: DetachedCheckRecord, head?: string | null): string {
	return `${record.request_id}:${head ?? record.head ?? ''}:${record.pr ?? ''}`;
}

/**
 * Wake the merge owner once a detached verification passes, unless a hold applies.
 * The wakeup key makes simultaneous and repeated sweeps idempotent.
 */
export function commitDetachedWake(
	store: TrackerPersistenceService,
	record: DetachedCheckRecord,
	ctx: { wakeupKey: string; at: number; autoLaunchPaused: boolean; githubRun?: string }
): DetachedCheckOutcome {
	const current = getDetachedCheck(store.database, record.item_id) ?? record;
	if (current.last_wakeup_key === ctx.wakeupKey && current.state === 'ready')
		return {
			itemId: record.item_id,
			action: 'deduplicated',
			wakeupKey: ctx.wakeupKey,
			reason: 'detached verification wakeup already committed'
		};
	const runs = new TrackerRunReadRepository(store.database, store.node);
	return store.commitLocal<DetachedCheckOutcome>(() => {
		const fresh = getDetachedCheck(store.database, record.item_id) ?? record;
		if (fresh.last_wakeup_key === ctx.wakeupKey && fresh.state === 'ready')
			return dedup(record.item_id, ctx.wakeupKey);
		const row = store.database.prepare(blockedItemSql).get(record.item_id) as
			| SharedCheckBlockedItemRow
			| undefined;
		if (row?.status !== 'blocked') {
			updateDetachedCheckState(store, fresh, {
				state: 'cleared',
				at: ctx.at,
				wakeupKey: ctx.wakeupKey
			});
			return {
				result: {
					itemId: record.item_id,
					action: 'cleared',
					wakeupKey: ctx.wakeupKey,
					reason: 'item is no longer blocked; detached wakeup cleared'
				}
			};
		}
		const review = pendingReview(store.database, fresh);
		if (review)
			return heldWake(store, fresh, {
				...ctx,
				wakeupKey: `${ctx.wakeupKey}:review`,
				hold: review,
				action: 'review'
			});
		const hold = evaluateResumeHold(row, runs, ctx.at, ctx.autoLaunchPaused);
		if (hold) return heldWake(store, fresh, { ...ctx, hold, action: 'held' });
		return resumedWake(store, fresh, row, ctx);
	});
}

function dedup(itemId: string, wakeupKey: string): { result: DetachedCheckOutcome } {
	return {
		result: {
			itemId,
			action: 'deduplicated',
			wakeupKey,
			reason: 'detached verification wakeup already committed'
		}
	};
}

function heldWake(
	store: TrackerPersistenceService,
	record: DetachedCheckRecord,
	ctx: {
		wakeupKey: string;
		at: number;
		hold: string;
		action: 'held' | 'review';
		githubRun?: string;
	}
): {
	result: DetachedCheckOutcome;
	operation?: { itemId: string; fields: Record<string, unknown> };
} {
	if (record.state === 'held' && record.last_wakeup_key === ctx.wakeupKey)
		return {
			result: {
				itemId: record.item_id,
				action: ctx.action,
				wakeupKey: ctx.wakeupKey,
				reason: ctx.hold
			}
		};
	updateDetachedCheckState(store, record, {
		state: 'held',
		at: ctx.at,
		wakeupKey: ctx.wakeupKey,
		githubRun: ctx.githubRun
	});
	if (ctx.action === 'held') {
		const fresh = getDetachedCheck(store.database, record.item_id) ?? record;
		alertDetachedCheck(store, { record: fresh, at: ctx.at, detail: 'ready', hold: ctx.hold });
	}
	return {
		result: {
			itemId: record.item_id,
			action: ctx.action,
			wakeupKey: ctx.wakeupKey,
			reason: ctx.hold
		},
		operation: {
			itemId: record.item_id,
			fields: {
				'note+': `Detached verification passed for shared check ${record.request_id}${record.pr ? ` / PR #${record.pr}` : ''}; wakeup held: ${ctx.hold}. Owner ${record.owner} keeps merge ownership.`
			}
		}
	};
}

function resumedWake(
	store: TrackerPersistenceService,
	record: DetachedCheckRecord,
	row: SharedCheckBlockedItemRow,
	ctx: { wakeupKey: string; at: number; githubRun?: string }
): {
	result: DetachedCheckOutcome;
	operation: { itemId: string; fields: Record<string, unknown> };
} {
	updateDetachedCheckState(store, record, {
		state: 'ready',
		at: ctx.at,
		wakeupKey: ctx.wakeupKey,
		githubRun: ctx.githubRun
	});
	const fresh = getDetachedCheck(store.database, record.item_id) ?? record;
	alertDetachedCheck(store, { record: fresh, at: ctx.at, detail: 'ready', counted: 'ready' });
	return {
		result: {
			itemId: record.item_id,
			action: 'ready',
			wakeupKey: ctx.wakeupKey,
			reason: `detached verification passed; woke ${record.owner}`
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
				'note+': `Detached verification passed: shared check ${record.request_id}${record.pr ? ` and GitHub checks for PR #${record.pr}` : ''} passed${record.head ? ` at ${record.head}` : ''}${ctx.githubRun ? ` (${ctx.githubRun})` : ''}${record.reviewer ? `; ${record.reviewer} review verified` : ''}; resuming for ${record.owner}. This grants no merge permission.`
			}
		}
	};
}
