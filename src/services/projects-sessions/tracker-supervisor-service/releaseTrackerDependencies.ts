// @harness-uid u_46eur7qage
import { randomUUID } from 'node:crypto';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type {
	TrackerDependencyBlock,
	TrackerDependencyMatch
} from './releaseTrackerDependencies.types';

const blocked = `SELECT id, blocked_reason, kind, every, schedule_never, auto, launch_target, computer
	FROM items WHERE deleted = 0 AND title IS NOT NULL AND status = 'blocked'
	AND (needs_daniel = 0 OR resolved = 1) AND chief_review IS NULL
	AND blocked_reason LIKE 'waiting on %'`;

// Longer prose can describe additional prerequisites. Only a standalone item reference is actionable.
const dependencyReason = /^waiting on (?:item )?([a-z0-9]{6,10})[.!]?$/i;

/** Release satisfied item dependencies and journal their launch requests in the same write. */
export function releaseTrackerDependencies(store: TrackerPersistenceService): void {
	const database = store.database;
	const candidates = database.prepare(blocked).all() as unknown as TrackerDependencyBlock[];
	const current = database.prepare(blocked + ' AND id = ?');
	const runs = new TrackerRunReadRepository(database, store.node);
	for (const candidate of candidates) {
		if (!completedDependency(store, candidate)) continue;
		store.commitLocal(() => {
			const row = current.get(candidate.id) as TrackerDependencyBlock | undefined;
			const dependency = row && completedDependency(store, row);
			if (!row || !dependency) return { result: undefined };
			const fields = {
				status: 'in_progress',
				blocked_reason: null,
				...dependencyLaunch(row, runs),
				'note+': `unblocked: dependency ${dependency} is done`
			};
			return { result: undefined, operation: { itemId: row.id, fields } };
		});
	}
}

function completedDependency(store: TrackerPersistenceService, item: TrackerDependencyBlock) {
	const ref = dependencyReason.exec(item.blocked_reason.trim())?.[1].toLowerCase();
	if (!ref) return undefined;
	const [match, other] = store.database
		.prepare(
			`SELECT id, status FROM items WHERE deleted = 0 AND title IS NOT NULL
			AND id LIKE ? || '%' ORDER BY (id = ?) DESC LIMIT 2`
		)
		.all(ref, ref) as TrackerDependencyMatch[];
	return match?.status === 'done' && (match.id === ref || !other) ? String(match.id) : undefined;
}

function dependencyLaunch(item: TrackerDependencyBlock, runs: TrackerRunReadRepository) {
	const { id, kind, every, schedule_never, auto, launch_target, computer } = item;
	if ((kind && kind !== 'task') || every || schedule_never) return {};
	if (auto && !runs.launchConsumed(id, auto, true)) return {};
	return {
		auto: randomUUID(),
		launch_source: 'automatic',
		launch_target: launch_target ?? computer,
		launch_pick: null
	};
}
