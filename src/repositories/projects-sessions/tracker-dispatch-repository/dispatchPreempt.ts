// @harness-uid u_rm4fhyiedr
import { randomUUID } from 'node:crypto';
import {
	canonicalNode,
	schedulingHold
} from '../../../services/agents-providers/tracker-dispatcher-service/launchEligibility';
import { finishRun } from '../../../services/agents-providers/tracker-dispatcher-service/runReceipt';
import type {
	TrackerDispatchSnapshot,
	TrackerRunReceipt
} from '../../../services/agents-providers/TrackerDispatcherService.types';
import type { TrackerPersistenceService } from '../../../services/projects-sessions/TrackerPersistenceService';
import type { TrackerRankableItem } from '../../../utils/projects-sessions/trackerPriorityRank';
import {
	trackerMapPriorityRank,
	trackerPriorityRank
} from '../../../utils/projects-sessions/trackerPriorityRank';
import type { JoinedRunningRow, PreemptibleRun } from './dispatchPreempt.types';
import { dispatchRunRows, persistDispatchRun } from './dispatchRunRows';

export type { PreemptibleRun };

/** Find local running managed runs eligible for urgent preemption (lowest priority first). */
export function findPreemptibleRuns(
	store: TrackerPersistenceService,
	node: string,
	{
		mapPriority,
		resolveParent
	}: {
		mapPriority?: readonly string[];
		resolveParent?: (id: string) => TrackerRankableItem | undefined;
	}
): PreemptibleRun[] {
	const rows = store.database
		.prepare(
			`SELECT r.*, r.id AS run_id, m.v AS reservation,
			i.priority AS item_priority, i.title AS item_title, i.notes AS item_notes,
			i.parent AS item_parent, i.project AS item_project, i.agent AS item_agent,
			i.repo AS item_repo, i.kind AS item_kind, i.clocks AS item_clocks,
			i.created_at AS item_created_at, i.due AS item_due
		FROM runs r
		JOIN meta m ON m.k = 'harness_dispatch_run:' || r.id
		JOIN items i ON i.id = r.item_id
		WHERE r.state = 'running' AND i.deleted = 0 AND i.status IN ('open','in_progress')
			AND coalesce(i.priority, 'normal') <> 'urgent'
			AND NOT ((i.needs_daniel = 1 AND coalesce(i.resolved, 0) = 0) OR i.chief_review IS NOT NULL)`
		)
		.all() as JoinedRunningRow[];

	const candidates: PreemptibleRun[] = [];
	const runsCache = new Map<string, TrackerRunReceipt[]>();
	for (const row of rows) {
		let itemRuns = runsCache.get(row.item_id);
		if (!itemRuns) {
			itemRuns = dispatchRunRows(store.database, node, row.item_id);
			runsCache.set(row.item_id, itemRuns);
		}
		const run = itemRuns.find((entry) => entry.id === row.run_id && entry.node === node);
		if (!run || run.revision < 0 || run.state !== 'running' || hasLiveHandoff(store, run)) continue;
		candidates.push({
			run,
			startedAt: run.resumed_at ?? run.started_at ?? run.queued_at,
			item: toRankableItem(row)
		});
	}
	return candidates.sort((a, b) => {
		const byPriority = trackerPriorityRank(b.item.priority) - trackerPriorityRank(a.item.priority);
		if (byPriority !== 0) return byPriority;
		const byMap =
			trackerMapPriorityRank(b.item, mapPriority, resolveParent) -
			trackerMapPriorityRank(a.item, mapPriority, resolveParent);
		return byMap || b.startedAt - a.startedAt || a.item.id.localeCompare(b.item.id);
	});
}

function toRankableItem(row: JoinedRunningRow): TrackerRankableItem {
	return {
		id: row.item_id,
		priority: row.item_priority,
		title: row.item_title,
		notes: row.item_notes,
		parent: row.item_parent,
		project: row.item_project,
		agent: row.item_agent,
		repo: row.item_repo,
		kind: row.item_kind,
		clocks: row.item_clocks,
		created_at: row.item_created_at,
		due: row.item_due
	};
}

function hasLiveHandoff(store: TrackerPersistenceService, run: TrackerRunReceipt): boolean {
	for (const sessionId of [run.session_id, run.host_session_id]) {
		if (sessionId && store.getMeta(`tracker_context_close:${sessionId}`) !== null) return true;
	}
	const alerts = JSON.parse(store.getMeta('watchdog_alerts') ?? '{}') as Record<
		string,
		{ item_id?: string; kind?: string }
	>;
	if (Object.values(alerts).some((a) => a.item_id === run.item_id && a.kind === 'context'))
		return true;
	const since = run.resumed_at ?? run.started_at ?? run.queued_at;
	const notes = store.database
		.prepare('SELECT text, hlc FROM item_notes WHERE item_id = ?')
		.all(run.item_id) as { text: string; hlc: string }[];
	return notes.some(
		({ text, hlc }) =>
			/^stopped: watchdog context handoff/i.test(text) &&
			Date.parse(hlc.split('/')[0] ?? '') >= since
	);
}

/** Finish a stopped run for urgent preemption and requeue its item as open with a fresh auto token. */
export function commitPreemptedRun(
	store: TrackerPersistenceService,
	read: (id: string) => TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	{ node, now, urgentItemId }: { node: string; now: () => number; urgentItemId: string }
): boolean {
	return store.commitLocal(() => {
		const snapshot = read(run.item_id);
		const current = snapshot.runs.find(
			(entry) => entry.id === run.id && entry.node === node && entry.revision === run.revision
		);
		if (!current || current.revision < 0 || current.state !== 'running') return { result: false };
		const item = snapshot.item;
		if (!item || item.awaitingAnswer || schedulingHold(item, now()) !== null)
			return { result: false };
		if (hasLiveHandoff(store, current)) return { result: false };
		const reason = `preempted by urgent item ${urgentItemId}`;
		persistDispatchRun(
			store,
			finishRun(current, { outcome: 'abandoned', reason, now: now() }),
			node
		);
		const target = item.repo ? canonicalNode(node, {}) : (item.computer ?? 'auto');
		return {
			result: true,
			operation: {
				itemId: run.item_id,
				fields: {
					status: 'open',
					blocked_reason: null,
					auto: randomUUID(),
					launch_source: 'automatic',
					computer: target,
					launch_target: target,
					schedule_off: null,
					schedule_hold_reason: null,
					area_release: current.auto_token,
					area_attempt: current.attempt,
					'note+': `Run #${current.id} ${reason}; requeued`
				}
			}
		};
	});
}
