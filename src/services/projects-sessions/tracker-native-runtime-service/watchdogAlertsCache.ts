// @harness-uid u_bl6xl2h4a3
import type { z } from 'zod';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { trackerWatchdogAlerts } from './trackerHostWatchdogSchema';

type AlertMap = z.infer<typeof trackerWatchdogAlerts>;
interface CachedAlerts {
	raw: string | null;
	alerts: AlertMap;
}
interface AlertBatch {
	depth: number;
	entry?: CachedAlerts;
}

const parsedCache = new WeakMap<TrackerPersistenceService, CachedAlerts>();
const activeBatches = new WeakMap<TrackerPersistenceService, AlertBatch>();

/** Read and validate `watchdog_alerts`, reusing the parsed map while the raw blob is unchanged. */
export function readCachedWatchdogAlerts(store: TrackerPersistenceService): AlertMap {
	return { ...loadEntry(store).alerts };
}

/** Read a single alert entry without cloning the full map. */
export function readCachedWatchdogAlert(
	store: TrackerPersistenceService,
	key: string
): AlertMap[string] | undefined {
	return loadEntry(store).alerts[key];
}

function loadEntry(store: TrackerPersistenceService): CachedAlerts {
	const batch = activeBatches.get(store);
	if (batch?.entry) return batch.entry;
	const raw = store.getMeta('watchdog_alerts');
	const previous = parsedCache.get(store);
	const entry =
		previous?.raw === raw
			? previous
			: { raw, alerts: trackerWatchdogAlerts.parse(JSON.parse(raw ?? '{}')) };
	parsedCache.set(store, entry);
	if (batch) batch.entry = entry;
	return entry;
}

/** Persist `watchdog_alerts` and invalidate any cached snapshot in one place. */
export function writeWatchdogAlerts(store: TrackerPersistenceService, alerts: AlertMap): void {
	store.writeMeta({ watchdog_alerts: JSON.stringify(alerts) });
	invalidateWatchdogAlertsCache(store);
}

/** Reuse one SQLite read of `watchdog_alerts` across a synchronous sweep unless a write occurs. */
export function withCachedWatchdogAlerts<T>(store: TrackerPersistenceService, run: () => T): T {
	const batch = activeBatches.get(store) ?? { depth: 0 };
	batch.depth++;
	activeBatches.set(store, batch);
	try {
		return run();
	} finally {
		batch.depth--;
		if (batch.depth === 0) activeBatches.delete(store);
	}
}

/** Drop any active batch snapshot after writing `watchdog_alerts` so later reads see the write. */
export function invalidateWatchdogAlertsCache(store: TrackerPersistenceService): void {
	const batch = activeBatches.get(store);
	if (batch) batch.entry = undefined;
	parsedCache.delete(store);
}
