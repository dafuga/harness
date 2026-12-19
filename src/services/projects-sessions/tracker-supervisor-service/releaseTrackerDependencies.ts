// @harness-uid u_46eur7qage
import { randomUUID } from 'node:crypto';
import { liveLaunchRun } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchCommit';
import { trackerManualIntakeProjection } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import {
	describeTrackerScheduleHold,
	trackerScheduleHold
} from '../../../utils/projects-sessions/trackerScheduleHold';
import {
	formatPendingGates,
	pendingBlockedGates,
	resolveUpstreamId
} from '../tracker-native-runtime-service/trackerDependencyWaits';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type {
	TrackerDependencyBlock,
	TrackerDependencyMatch
} from './releaseTrackerDependencies.types';

const blocked = `SELECT i.id, i.blocked_reason, i.blocked_on, i.blocked_gates, i.blocked_parked,
	i.parked_until, i.kind, i.every, i.schedule_off, i.schedule_never,
	i.schedule_hold_reason, ${trackerManualIntakeProjection}, i.clocks, i.created_at, i.updated_at,
	i.auto, i.launch_target, i.computer
	FROM items i WHERE i.deleted = 0 AND i.title IS NOT NULL AND i.status = 'blocked'
	AND (i.needs_daniel = 0 OR i.resolved = 1) AND i.chief_review IS NULL
	AND (i.blocked_reason LIKE 'waiting on %' OR i.blocked_on IS NOT NULL)`;

// Longer prose can describe additional prerequisites. Only a standalone item reference is actionable.
const dependencyReason = /^waiting on (?:item )?([a-z0-9]{6,10})[.!]?$/i;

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
			const holdReason = releaseHoldReason(database, row, store.now());
			if (holdReason) return acknowledgeHeldRelease(database, row.id, dependency, holdReason);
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
				blocked_gates: null,
				blocked_parked: 0,
				...dependencyLaunch(row, runs),
				'note+': `unblocked: dependency ${dependency} is done`
			};
			return { result: undefined, operation: { itemId: row.id, fields } };
		});
	}
}

function releaseHoldReason(
	database: TrackerPersistenceService['database'],
	row: TrackerDependencyBlock,
	now: number
): string | undefined {
	const hold = trackerScheduleHold(row, now) ?? parkedWaitHold(row, now);
	const pending = pendingBlockedGates(database, row.blocked_gates);
	const reasons = [
		hold && describeTrackerScheduleHold(hold),
		pending.length > 0 && `remaining gates: ${formatPendingGates(pending)}`
	].filter(Boolean);
	return reasons.length ? reasons.join('; ') : undefined;
}

function parkedWaitHold(row: TrackerDependencyBlock, now: number) {
	if (Number(row.blocked_parked ?? 0) === 1) return { reason: 'Item is parked', until: null };
	if (row.parked_until && Date.parse(row.parked_until) > now)
		return { reason: 'Item is parked', until: row.parked_until };
	return null;
}

function acknowledgeHeldRelease(
	database: TrackerPersistenceService['database'],
	itemId: string,
	dependency: string,
	reason: string
) {
	const text = `dependency ${dependency} is done; release held (${reason}); manual follow-up required`;
	const seen = database
		.prepare('SELECT 1 FROM item_notes WHERE item_id = ? AND text = ? LIMIT 1')
		.get(itemId, text);
	return seen
		? { result: undefined }
		: { result: undefined, operation: { itemId, fields: { 'note+': text } } };
}

function completedDependency(store: TrackerPersistenceService, item: TrackerDependencyBlock) {
	// A structured blocked_on releases on its resolved upstream alone; a legacy free-text wait
	// releases only for the standalone `waiting on <item-id>` reason, as before.
	const structured = item.blocked_on?.trim().toLowerCase();
	const legacy = dependencyReason.exec(item.blocked_reason.trim())?.[1].toLowerCase();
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
