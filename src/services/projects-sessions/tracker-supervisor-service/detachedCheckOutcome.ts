// @harness-uid u_46eur7qage
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import {
	alertDetachedCheck,
	updateDetachedCheckState
} from '../tracker-native-runtime-service/trackerDetachedCheckAlerts';
import { getDetachedCheck } from '../tracker-native-runtime-service/trackerDetachedChecks';
import type { DetachedCheckRecord } from '../tracker-native-runtime-service/trackerDetachedChecks.types';
import { commitDetachedWake, detachedWakeupKey } from './detachedCheckCommit';
import type { DetachedCheckInspection, DetachedCheckOutcome } from './detachedCheck.types';
import type { DecideContext } from './detachedCheckRecheck.types';

function pinHead(ctx: DecideContext): void {
	if (ctx.pinned && !ctx.record.head)
		updateDetachedCheckState(ctx.store, ctx.record, {
			state: ctx.record.state,
			at: ctx.at,
			head: ctx.pinned
		});
}

export function decideOutcome(ctx: DecideContext): DetachedCheckOutcome {
	pinHead(ctx);
	return (
		supersededOutcome(ctx) ??
		failedOutcome(ctx) ??
		passedOutcome(ctx) ??
		pendingOutcome(
			ctx.store,
			ctx.record,
			ctx.at,
			ctx.inspection.shared === 'missing' ? 'missing' : 'waiting'
		)
	);
}

function supersededOutcome(ctx: DecideContext): DetachedCheckOutcome | undefined {
	const { github, tested } = ctx.inspection;
	const other = [github?.head, tested].find((head) => head && head !== ctx.pinned);
	if (!ctx.pinned || !other) return undefined;
	const fresh = freshRecord(ctx.store, ctx.record);
	updateDetachedCheckState(ctx.store, fresh, {
		state: 'superseded',
		at: ctx.at,
		githubRun: github?.run
	});
	alertDetachedCheck(ctx.store, {
		record: freshRecord(ctx.store, fresh),
		at: ctx.at,
		detail: 'superseded'
	});
	return {
		itemId: ctx.record.item_id,
		action: 'superseded',
		reason: `head ${other} does not match pinned head ${ctx.pinned}`
	};
}

function failedOutcome(ctx: DecideContext): DetachedCheckOutcome | undefined {
	const { inspection } = ctx;
	const { shared } = inspection;
	if (shared !== 'failed' && shared !== 'cancelled' && inspection.github?.state !== 'failed')
		return undefined;
	const detail =
		shared === 'failed' || shared === 'cancelled'
			? `shared check ${shared}`
			: 'GitHub checks failed';
	const fresh = freshRecord(ctx.store, ctx.record);
	updateDetachedCheckState(ctx.store, fresh, {
		state: 'failed',
		at: ctx.at,
		githubRun: inspection.github?.run
	});
	alertDetachedCheck(ctx.store, {
		record: freshRecord(ctx.store, fresh),
		at: ctx.at,
		detail: 'failed'
	});
	return { itemId: ctx.record.item_id, action: 'failed', reason: detail };
}

function passedOutcome(ctx: DecideContext): DetachedCheckOutcome | undefined {
	if (ctx.inspection.shared !== 'passed') return undefined;
	const github = ctx.inspection.github;
	if (ctx.record.pr && !pullRequestReady(ctx.record, github)) return undefined;
	const outcome = commitDetachedWake(ctx.store, ctx.record, {
		wakeupKey: detachedWakeupKey(ctx.record, ctx.pinned),
		at: ctx.at,
		autoLaunchPaused: ctx.port.isAutoLaunchPaused?.() === true,
		githubRun: github?.run
	});
	if (outcome.action !== 'review') return outcome;
	const late = pendingOutcome(ctx.store, ctx.record, ctx.at, 'waiting');
	return late.action === 'stale' ? late : outcome;
}

/** An unreadable PR cannot prove that the reviewed head is still its current head. */
function pullRequestReady(
	record: DetachedCheckRecord,
	github: DetachedCheckInspection['github']
): boolean {
	return github ? github.state === 'passed' : !record.reviewer;
}

export function pendingOutcome(
	store: TrackerPersistenceService,
	record: DetachedCheckRecord,
	at: number,
	detail: 'waiting' | 'missing'
): DetachedCheckOutcome {
	const fresh = freshRecord(store, record);
	if (fresh.recheck_at === null || at < fresh.recheck_at)
		return {
			itemId: fresh.item_id,
			action: detail === 'missing' ? 'missing' : 'waiting',
			reason:
				detail === 'missing'
					? 'shared check request not found in the queue yet'
					: 'detached verification still pending'
		};
	const word = detail === 'missing' ? 'missing' : 'stale';
	alertDetachedCheck(store, { record: fresh, at, detail: word, counted: word });
	return {
		itemId: fresh.item_id,
		action: detail === 'missing' ? 'missing' : 'stale',
		reason: `detached verification ${detail === 'missing' ? 'missing from the shared queue' : 'still pending'} past its recheck checkpoint ${new Date(fresh.recheck_at).toISOString()}`
	};
}

function freshRecord(
	store: TrackerPersistenceService,
	record: DetachedCheckRecord
): DetachedCheckRecord {
	return getDetachedCheck(store.database, record.item_id) ?? record;
}
