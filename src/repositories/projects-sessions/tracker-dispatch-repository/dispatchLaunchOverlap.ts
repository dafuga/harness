// @harness-uid u_ksy76trvsj
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import type { TrackerPersistenceService } from '../../../services/projects-sessions/TrackerPersistenceService';
import { TrackerRunReadRepository } from '../TrackerRunReadRepository';
import type { TrackerListedRun } from '../TrackerRunReadRepository.types';

/** Compare linked requests against known runs and order simultaneous pending intents. */
export function trackerLaunchOverlap(
	{ database, node }: Pick<TrackerPersistenceService, 'database' | 'node'>,
	itemId: string,
	{ now, startToken }: { now: number; startToken?: string }
) {
	if (startToken && /#force-[\da-f-]{36}$/.test(startToken)) return undefined;
	const runs = new TrackerRunReadRepository(database, node);
	for (const match of launchRelations(database, itemId)) {
		const history = runs.list({ itemId: match.id });
		const active = history.find((run) => liveLaunchRun(run, node, now));
		if (match.id === itemId && reusesLaunch(match, startToken)) continue;
		const owner = match.owner || 'Chief of Staff';
		if (active)
			return `Item ${match.id} already has run #${active.id} (${active.state}) on ${active.node}. Owner: ${owner}`;
		if (match.id !== itemId && pendingLaunchBefore(match, history, Boolean(startToken)))
			return `Item ${match.id} already has a pending launch. Owner: ${owner}`;
	}
	return undefined;
}

function reusesLaunch(match: ReturnType<typeof launchRelations>[number], startToken?: string) {
	return startToken !== undefined || Boolean(match.auto && match.status !== 'done');
}

export function liveLaunchRun(run: TrackerListedRun, node: string, now: number) {
	const seenAt = run.resumed_at ?? run.started_at ?? run.queued_at ?? 0;
	return (
		run.state !== 'finished' &&
		run.ended_at == null &&
		(run.node === node || now - seenAt <= 8 * 60 * 60_000)
	);
}

function launchRelations(database: SqliteDatabase, itemId: string) {
	return database
		.prepare(
			`SELECT related.id, related.owner, related.auto, related.status,
			coalesce(json_extract(related.clocks, '$.auto'), '') || related.id
				< coalesce(json_extract(item.clocks, '$.auto'), '') || item.id AS first
		FROM items item JOIN items related ON related.deleted = 0 AND
			(related.id = item.id OR (related.parent != '' AND substr(item.id, 1, length(related.parent)) = related.parent)
			OR (item.parent != '' AND substr(related.id, 1, length(item.parent)) = item.parent))
		WHERE item.id = ? ORDER BY related.id`
		)
		.all(itemId) as {
		id: string;
		owner: string | null;
		auto: string | null;
		status: string | null;
		first: number;
	}[];
}

function pendingLaunchBefore(
	match: ReturnType<typeof launchRelations>[number],
	history: TrackerListedRun[],
	dispatching: boolean
) {
	return Boolean(
		match.auto &&
		match.status !== 'done' &&
		match.status !== 'ignored' &&
		(!dispatching || match.first) &&
		!history.some(({ auto_token }) => auto_token === match.auto)
	);
}
