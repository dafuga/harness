// @harness-uid u_46eur7qage
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { backfillDetachedChecks } from '../tracker-native-runtime-service/trackerDetachedCheckStore';
import {
	getDetachedCheck,
	listActiveDetachedChecks
} from '../tracker-native-runtime-service/trackerDetachedChecks';
import { notedSharedCheck } from '../tracker-native-runtime-service/trackerDetachedReview';
import type { DetachedCheckRecord } from '../tracker-native-runtime-service/trackerDetachedChecks.types';
import type {
	DetachedCheckInspection,
	DetachedCheckOutcome,
	DetachedCheckPort
} from './detachedCheck.types';
import type { SweepContext } from './detachedCheckRecheck.types';
import { decideOutcome, pendingOutcome } from './detachedCheckOutcome';

const inFlight = new WeakMap<
	TrackerPersistenceService,
	Map<string, Promise<DetachedCheckOutcome>>
>();

/**
 * Monitor detached verifications after their clients exit: backfill structured records,
 * then alert once on stale, missing, failed or superseded checks and wake the merge
 * owner once on a terminal pass. Inspection errors stay pending, never fabricated failed.
 */
export async function sweepDetachedChecks(
	store: TrackerPersistenceService,
	port?: DetachedCheckPort,
	options: { now?: () => number; signal?: AbortSignal } = {}
): Promise<DetachedCheckOutcome[]> {
	const at = (options.now ?? store.now)();
	backfillDetachedChecks(store, at);
	const outcomes: DetachedCheckOutcome[] = [];
	for (const record of listActiveDetachedChecks(store.database)) {
		options.signal?.throwIfAborted();
		outcomes.push(await evaluateDetached(store, record, port, { at, signal: options.signal }));
	}
	return outcomes;
}

function evaluateDetached(
	store: TrackerPersistenceService,
	record: DetachedCheckRecord,
	port: DetachedCheckPort | undefined,
	ctx: SweepContext
): Promise<DetachedCheckOutcome> {
	const map = inFlight.get(store) ?? new Map<string, Promise<DetachedCheckOutcome>>();
	inFlight.set(store, map);
	const existing = map.get(record.item_id);
	if (existing)
		return existing.then(() => ({
			itemId: record.item_id,
			action: 'deduplicated' as const,
			reason: 'simultaneous detached-check wakeup deduplicated'
		}));
	const pending = inspect(store, record, port, ctx).finally(() => map.delete(record.item_id));
	map.set(record.item_id, pending);
	return pending;
}

async function inspect(
	store: TrackerPersistenceService,
	record: DetachedCheckRecord,
	port: DetachedCheckPort | undefined,
	ctx: SweepContext
): Promise<DetachedCheckOutcome> {
	const current = getDetachedCheck(store.database, record.item_id) ?? record;
	if (!port) return pendingOutcome(store, current, ctx.at, 'waiting');
	const inspected = await inspectSafely(store, current, port, ctx);
	if (!inspected) return pendingOutcome(store, current, ctx.at, 'waiting');
	// Another host's queue is unreadable here, but its result note replicates with the item.
	const noted = notedSharedCheck(store.database, current);
	const inspection = noted
		? { ...inspected, shared: noted.shared, tested: noted.commit }
		: inspected;
	return decideOutcome({
		store,
		record: current,
		port,
		inspection,
		at: ctx.at,
		pinned: current.head ?? inspection.github?.head ?? inspection.tested ?? null
	});
}

async function inspectSafely(
	store: TrackerPersistenceService,
	record: DetachedCheckRecord,
	port: DetachedCheckPort,
	ctx: SweepContext
): Promise<DetachedCheckInspection | undefined> {
	try {
		return await port.inspect(record, ctx.signal);
	} catch {
		ctx.signal?.throwIfAborted();
		return undefined;
	}
}
