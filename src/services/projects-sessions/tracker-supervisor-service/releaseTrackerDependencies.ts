// @harness-uid u_46eur7qage
import { randomUUID } from 'node:crypto';
import { liveLaunchRun } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchCommit';
import { trackerManualIntakeProjection } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import {
	dependencyEvidenceText,
	legacyDependencyRef
} from '../../../utils/projects-sessions/trackerDependencyReason';
import {
	describeTrackerScheduleHold,
	trackerScheduleHold
} from '../../../utils/projects-sessions/trackerScheduleHold';
import { resolveUpstreamId } from '../tracker-native-runtime-service/trackerDependencyWaits';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type {
	TrackerDependencyBlock,
	TrackerDependencyMatch
} from './releaseTrackerDependencies.types';

const blocked = `SELECT i.id, i.blocked_reason, i.blocked_on, i.blocked_owner, i.owner, i.parked_until,
	i.kind, i.every, i.schedule_off, i.schedule_never,
	i.schedule_hold_reason, ${trackerManualIntakeProjection}, i.clocks, i.created_at, i.updated_at,
	i.auto, i.launch_target, i.computer
	FROM items i WHERE i.deleted = 0 AND i.title IS NOT NULL AND i.status = 'blocked'
	AND (i.needs_daniel = 0 OR i.resolved = 1) AND i.chief_review IS NULL
	AND (i.blocked_reason LIKE 'waiting on %' OR i.blocked_reason LIKE 'parked behind %'
		OR i.blocked_on IS NOT NULL)`;

/** Release satisfied item dependencies and journal their launch requests in the same write. */
export function releaseTrackerDependencies(store: TrackerPersistenceService): void {
	const database = store.database;
	const candidates = database.prepare(blocked).all() as unknown as TrackerDependencyBlock[];
	const current = database.prepare(blocked + ' AND i.id = ?');
	const runs = new TrackerRunReadRepository(database, store.node);
	for (const candidate of candidates) {
		if (!completedDependency(store, candidate)) continue;
		store.commitLocal(() => {
			const row = current.get(candidate.id) as TrackerDependencyBlock | undefined;
			const dependency = row && completedDependency(store, row);
			if (!row || !dependency) return { result: undefined };
			const hold = trackerScheduleHold(row, store.now()) ?? parkedHold(row, store.now());
			if (hold) return acknowledgeHeldRelease(database, row.id, dependency, hold);
			// Recheck live runs at the wakeup: a waiting item that already has a live run
			// must not be launched again, whatever released its previous attempt.
			if (runs.list({ itemId: row.id }).some((run) => liveLaunchRun(run, store.node, store.now())))
				return { result: undefined };
			const fields = {
				status: 'in_progress',
				blocked_reason: null,
				blocked_on: null,
				blocked_owner: null,
				blocked_recheck_at: null,
				...dependencyLaunch(row, runs),
				'note+': handoffNote(row, dependency)
			};
			return { result: undefined, operation: { itemId: row.id, fields } };
		});
	}
}

function acknowledgeHeldRelease(
	database: TrackerPersistenceService['database'],
	itemId: string,
	dependency: string,
	hold: { reason: string; until: string | null }
) {
	const text = `dependency ${dependency} is done; release held (${describeTrackerScheduleHold(hold)}); manual follow-up required`;
	const seen = database
		.prepare('SELECT 1 FROM item_notes WHERE item_id = ? AND text = ? LIMIT 1')
		.get(itemId, text);
	return seen
		? { result: undefined }
		: { result: undefined, operation: { itemId, fields: { 'note+': text } } };
}

/** A waiter's own future parked_until is an explicit hold release must acknowledge, not override. */
function parkedHold(
	row: TrackerDependencyBlock,
	now: number
): { reason: string; until: string } | undefined {
	return row.parked_until && Date.parse(row.parked_until) > now
		? { reason: `parked until ${row.parked_until}`, until: row.parked_until }
		: undefined;
}

/** The release handoff preserves the accountable owner and any acceptance evidence from the reason. */
function handoffNote(row: TrackerDependencyBlock, dependency: string): string {
	const owner = [row.blocked_owner?.trim(), row.owner?.trim()].find(Boolean);
	const evidence = dependencyEvidenceText(row.blocked_reason);
	return (
		`unblocked: dependency ${dependency} is done` +
		(owner ? ` (owner: ${owner})` : '') +
		(evidence ? `; acceptance evidence: ${evidence}` : '')
	);
}

function completedDependency(store: TrackerPersistenceService, item: TrackerDependencyBlock) {
	// A structured blocked_on releases on its resolved upstream alone; a legacy free-text wait
	// releases only for a standalone `waiting on <item-id>` / `parked behind <item-id>` reason
	// or one whose suffix is acceptance evidence after a separator, as before for longer prose.
	const structured = item.blocked_on?.trim().toLowerCase();
	const legacy = legacyDependencyRef(item.blocked_reason.trim());
	const ref = [structured, legacy].find(Boolean);
	if (!ref) return undefined;
	const id = resolveUpstreamId(store.database, ref);
	if (!id) return undefined;
	const row = store.database.prepare('SELECT status FROM items WHERE id = ?').get(id) as
		| TrackerDependencyMatch
		| undefined;
	return row?.status === 'done' ? id : undefined;
}

function dependencyLaunch(item: TrackerDependencyBlock, runs: TrackerRunReadRepository) {
	const { id, kind, every, schedule_never, auto, launch_target, computer } = item;
	if ((kind && kind !== 'task') || every || Number(schedule_never) === 1) return {};
	if (auto && !runs.launchConsumed(id, auto, true)) return {};
	return {
		auto: randomUUID(),
		launch_source: 'automatic',
		launch_target: launch_target ?? computer,
		launch_pick: null
	};
}
