// @harness-uid u_26o6t443fe
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import type { TrackerRunReceipt } from '../../../services/agents-providers/TrackerDispatcherService.types';
import { trackerHomeProject } from '../../../utils/projects-sessions/trackerCpuBudget';
import {
	compareTrackerLaunchCandidates,
	type TrackerRankableItem
} from '../../../utils/projects-sessions/trackerPriorityRank';
import type { TrackerDispatchCandidate } from '../TrackerDispatchRepository.types';
import { dispatchLaunchSource } from './dispatchItemFields';

export function createParentResolver(database: SqliteDatabase) {
	const cache = new Map<string, TrackerRankableItem | undefined>();
	const stmt = database.prepare(
		'SELECT id, priority, title, notes, parent, project, agent, repo, kind, clocks, created_at, due FROM items WHERE id = ?'
	);
	return (id: string) => {
		if (cache.has(id)) return cache.get(id);
		const row = stmt.get(id) as TrackerRankableItem | undefined;
		cache.set(id, row);
		return row;
	};
}

export function queryDispatchCandidates(
	database: SqliteDatabase,
	{ budget, mapPriority }: { budget: boolean; mapPriority?: readonly string[] }
): TrackerDispatchCandidate[] {
	const rows = database
		.prepare(
			`SELECT i.id, i.auto, i.priority, i.title, i.notes, i.parent, i.project, i.agent, i.repo,
			i.kind, i.clocks, i.created_at, i.due,
			${dispatchLaunchSource} AS launch_source, nullif(coalesce(launch_target, computer), 'auto') AS launch_target
		FROM items i WHERE deleted = 0 AND title IS NOT NULL AND (needs_daniel = 0 OR resolved = 1) AND chief_review IS NULL
		AND status IN ('open','in_progress') AND every IS NULL AND coalesce(kind, 'task') = 'task'
		AND (i.auto IS NULL OR (
			NOT EXISTS (SELECT 1 FROM runs r WHERE r.item_id = i.id AND r.auto_token = i.auto)
			AND NOT EXISTS (SELECT 1 FROM remote_runs r WHERE r.item_id = i.id AND r.auto_token = i.auto)
		))`
		)
		.all() as (TrackerDispatchCandidate & TrackerRankableItem)[];
	const resolveParent = createParentResolver(database);
	return rows
		.sort((a, b) => compareRow(a, b, { budget, mapPriority, resolveParent }))
		.map(({ id, auto, priority, launch_source, launch_target }) => ({
			id,
			auto,
			priority,
			launch_source,
			launch_target
		}));
}

function compareRow(
	a: TrackerDispatchCandidate & TrackerRankableItem,
	b: TrackerDispatchCandidate & TrackerRankableItem,
	options: {
		budget: boolean;
		mapPriority?: readonly string[];
		resolveParent: (id: string) => TrackerRankableItem | undefined;
	}
): number {
	if (options.budget) {
		const byHome = nonHomeRank(a) - nonHomeRank(b);
		if (byHome !== 0) return byHome;
	}
	const byManual = manualRank(a) - manualRank(b);
	if (byManual !== 0) return byManual;
	return compareTrackerLaunchCandidates(a, b, options);
}

function nonHomeRank(item: TrackerRankableItem): number {
	return (item.project ?? item.agent ?? '').toLowerCase() !== trackerHomeProject ? 1 : 0;
}

function manualRank(item: TrackerDispatchCandidate): number {
	return item.auto === null || item.launch_source !== 'manual' ? 1 : 0;
}

export function sortDispatchRuns(
	database: SqliteDatabase,
	runs: readonly TrackerRunReceipt[],
	mapPriority?: readonly string[]
): TrackerRunReceipt[] {
	if (runs.length <= 1) return [...runs];
	const resolveParent = createParentResolver(database);
	const items = new Map(runs.map((run) => [run.item_id, resolveParent(run.item_id)]));
	return [...runs].sort((a, b) => {
		const itemA = items.get(a.item_id);
		const itemB = items.get(b.item_id);
		if (!itemA || !itemB) return a.id - b.id;
		return compareTrackerLaunchCandidates(itemA, itemB, { mapPriority, resolveParent });
	});
}
