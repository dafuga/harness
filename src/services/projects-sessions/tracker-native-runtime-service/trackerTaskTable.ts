// @harness-uid u_bl6xl2h4a3
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { parseTrackerModelStatus } from '../../../utils/agents-providers/parseTrackerModelStatus';
import type { TrackerTaskTable } from '../../../utils/agents-providers/parseTrackerModelStatus.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { TrackerTaskTableStore } from './trackerTaskTable.types';
import type { TrackerWireValue } from '../TrackerHubSyncService.types';

const metaKey = 'tracker_task_table';
const model = z.string().min(1).max(160).optional();
const stored = z.object({
	table: z.object({
		defaultAstra: z.literal(true).optional(),
		defaultEmber: z.literal(true).optional(),
		mapEmberEscapes: z.array(z.string().min(1).max(160)).max(80).optional(),
		defaultAntigravity: z.literal(true).optional(),
		defaultGemini: z.literal('neon').optional(),
		coordinator: model,
		design: model,
		deployBuildflexity: model,
		deploy: model
	}),
	set_at: z.number()
});

function readStored(store: Pick<TrackerPersistenceService, 'getMeta'>) {
	const value = store.getMeta(metaKey);
	return value ? stored.parse(JSON.parse(value)) : undefined;
}

/**
 * The task-type table now in force. The hub rereads model-status.md when given its path; a
 * missing or unreadable table keeps the last good one. Other computers get the hub's by sync.
 */
export function trackerTaskTable(
	store: TrackerTaskTableStore,
	file: string | undefined,
	now: number
): TrackerTaskTable | undefined {
	const previous = readStored(store);
	const table = file ? tableFromFile(file) : undefined;
	if (!table || JSON.stringify(table) === JSON.stringify(previous?.table)) return previous?.table;
	store.writeMeta({ [metaKey]: JSON.stringify({ table, set_at: now }) });
	return table;
}

function tableFromFile(file: string): TrackerTaskTable | undefined {
	let text: string;
	try {
		text = readFileSync(file, 'utf8');
	} catch {
		return undefined;
	}
	const table = parseTrackerModelStatus(text);
	return Object.keys(table).length ? table : undefined;
}

/** What the hub sends each spoke with a journal pull. */
export function trackerTaskTablePolicy(
	store: TrackerTaskTableStore,
	file: string | undefined,
	now: number
) {
	trackerTaskTable(store, file, now);
	const current = readStored(store);
	return current ? { task_table: current } : {};
}

/** Take the hub's table when it changed after the one held here. */
export function observeTrackerTaskTable(
	store: TrackerTaskTableStore,
	policy: TrackerWireValue
): void {
	const incoming = z.object({ task_table: stored }).safeParse(policy);
	if (!incoming.success) return;
	const next = incoming.data.task_table;
	if (next.set_at <= (readStored(store)?.set_at ?? -1)) return;
	store.writeMeta({ [metaKey]: JSON.stringify(next) });
}
