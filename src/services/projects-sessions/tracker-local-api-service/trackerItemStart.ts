// @harness-uid u_g7kdpz7bel
import type { TrackerItemInput } from '../../../utils/projects-sessions/normalizeTrackerItemFields.types';
import type { TrackerItemAction } from '../../../utils/projects-sessions/planTrackerItemMutation.types';
import type { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { handStartNote } from '../tracker-native-runtime-service/trackerManualLiveness';
import { guardTrackerItemStart } from './trackerLocalItemMutation';

export function guardTrackerStartAction(
	ports: { store: TrackerPersistenceService; items: TrackerItemReadRepository },
	action: TrackerItemAction | 'add' | undefined,
	{ itemId, body }: { itemId: string; body: TrackerItemInput }
) {
	if (action !== 'start') return;
	const item = ports.items.getStored(itemId);
	guardTrackerItemStart({ database: ports.store.database, item, sessionRun: body.session_run });
}

/** A start that no managed run made is the hand session's first liveness signal. */
export function recordTrackerHandStart(
	store: TrackerPersistenceService,
	action: TrackerItemAction | 'add' | undefined,
	{ itemId, actor, body }: { itemId: string; actor: string | null; body: TrackerItemInput }
): void {
	if (action !== 'start' || body.session_run || unfinishedRun(store, itemId)) return;
	store.appendLocal({ itemId, actor, fields: { 'note+': `${handStartNote} ${store.node}.` } });
}

function unfinishedRun({ database }: TrackerPersistenceService, itemId: string): boolean {
	const table = "SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'runs'";
	if (!database.prepare(table).get()) return false;
	const unfinished = "SELECT 1 FROM runs WHERE item_id = ? AND state <> 'finished'";
	return Boolean(database.prepare(unfinished).get(itemId));
}
