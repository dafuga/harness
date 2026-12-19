// @harness-uid u_bl6xl2h4a3
import { WatchdogPaneService } from '../WatchdogPaneService';
import { isTrackerAwaitingAnswer } from '../../../utils/projects-sessions/isTrackerAwaitingAnswer';
import type { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type {
	WatchdogItem,
	WatchdogPane,
	WatchdogRun,
	WatchdogScan
} from '../WatchdogPaneService.types';
import { createHash } from 'node:crypto';
import { trackerSessionItemPrefix } from '../tracker-local-api-service/trackerLocalItemMutation';
import type { TrackerHandoffAttempt } from './trackerWatchdogContext.types';
import { heldTrackerProviders } from './trackerProviderHolds';
import { trackerWatchdogAlerts } from './trackerHostWatchdogSchema';
import { trackerMachineSample } from './trackerFleetSampleSchema';
import { staleDispatchHeartbeatKind } from './trackerCosAlertKinds';
import { trackerStallFields } from './trackerStallEvents';

const panesService = new WatchdogPaneService();

export function sessionAlertApplies(
	item: (Pick<TrackerItem, 'status'> & { confirm?: TrackerItem['confirm'] }) | undefined,
	pane: WatchdogPane | undefined,
	{ kind, identity }: { kind: string; identity: string }
): boolean {
	if (item?.status !== 'in_progress' || !pane || item.confirm === 'deploy') return false;
	const idle = panesService.idlePrompt(pane) !== null;
	// An idle composer uses its own continuation budget, even past the run ETA.
	if (kind === 'overdue') return !idle;
	return kind !== 'idle' || (idle && pane.key === identity);
}

export function watchdogItem(item: TrackerItem): WatchdogItem {
	return {
		id: item.id,
		title: item.title ?? '',
		status: (item.status ?? 'ignored') as WatchdogItem['status'],
		deleted: item.deleted,
		needsDaniel: isTrackerAwaitingAnswer(item),
		deployGate: item.confirm === 'deploy',
		resolved: !item.review_status && item.resolved,
		question: item.question,
		contextLimit: item.context_limit,
		notes: item.notes_log.map(({ node, text, at }) => ({
			node: node ?? '',
			text,
			at: Date.parse(at)
		}))
	};
}

export function localWatchdogRuns(store: TrackerPersistenceService): WatchdogRun[] {
	const { database } = store;
	if (!database.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'runs' AND type = 'table'").get())
		return [];
	return database
		.prepare(
			`SELECT
		id, item_id AS itemId, cli, state, tmux, outcome, idle_nudges AS idleNudges,
		watch_pane AS watchPane, started_at AS startedAt, resumed_at AS resumedAt,
		idle_nudged_at AS idleNudgedAt, idle_escalated_at AS idleEscalatedAt
		FROM runs WHERE state IN ('running','observed') AND cli IN ('codex','claude','gemini')`
		)
		.all() as WatchdogRun[];
}

export function readWatchdogAlerts(store: TrackerPersistenceService) {
	return trackerWatchdogAlerts.parse(JSON.parse(store.getMeta('watchdog_alerts') ?? '{}'));
}

export function finishObservedRuns(
	store: TrackerPersistenceService,
	ids: readonly number[],
	now: number
): void {
	for (const id of ids) finishObservedRun(store, id, now);
}

function finishObservedRun(store: TrackerPersistenceService, id: number, now: number): void {
	store.commitLocal(() => {
		const reason = 'Hand-launched session ended or its item closed';
		const run = store.database
			.prepare(
				`UPDATE runs SET state = 'finished', outcome = 'abandoned', failure_reason = ?,
				ended_at = ? WHERE id = ? AND state = 'observed' RETURNING item_id`
			)
			.get(reason, now, id) as { item_id: string } | undefined;
		const fields = trackerStallFields('abandoned', reason, String(id));
		return { result: undefined, operation: run && { itemId: run.item_id, fields } };
	});
}
export function watchdogSnapshot(
	store: TrackerPersistenceService,
	items: readonly TrackerItem[],
	panes: readonly WatchdogPane[],
	now: number
): WatchdogScan {
	const allItems = items.map(watchdogItem);
	const runs = localWatchdogRuns(store);
	for (const pane of panes) {
		const run = runs.find(
			(candidate) => candidate.tmux === pane.name || candidate.watchPane === pane.key
		);
		if (!run) continue;
		const { at, count } = readPaneNudges(store, pane, run);
		run.idleNudgedAt = at;
		run.idleNudges = count;
	}
	return {
		panes,
		runs,
		items: allItems,
		now,
		host: store.node,
		quotaHolds: heldTrackerProviders(store)
	};
}

export function readPaneNudges(
	store: TrackerPersistenceService,
	pane: WatchdogPane,
	run?: WatchdogRun
): { at: number; count: number } {
	const [timestamp, attempts = '1'] = (store.getMeta(paneNudgeKey(pane)) ?? '').split(':');
	const { resumedAt, startedAt, idleNudgedAt, idleNudges = 0 } = run ?? {};
	const at = Number(timestamp);
	const started = resumedAt ?? startedAt ?? pane.createdAt;
	const history = { at: Number(idleNudgedAt) || 0, count: idleNudges };
	if (!(at >= Math.max(1, started))) return history;
	return { at: Math.max(history.at, at), count: Math.max(history.count, Number(attempts) || 0) };
}

export function paneNudgeKey({ key }: WatchdogPane): string {
	return 'tracker_host_watchdog_nudge:' + createHash('sha256').update(key).digest('hex');
}
export function handoffRunOwnership(
	store: TrackerPersistenceService,
	{ id, runId, pane }: { id: string; runId: number; pane: WatchdogPane }
): Pick<TrackerHandoffAttempt, 'token' | 'observed'> | undefined {
	const row = store.database
		.prepare(
			`SELECT state, model, session_id AS token FROM runs
		WHERE id = ? AND item_id = ? AND tmux = ?
		AND (state = 'running' OR (state = 'observed' AND watch_pane = ?))
		AND ABS(started_at - ?) <= 60000
		AND NOT EXISTS (
			SELECT 1 FROM meta link JOIN items owner ON owner.id = link.v
			WHERE link.k GLOB ? AND owner.deleted = 0 AND owner.status NOT IN ('done', 'ignored')
		)`
		)
		.get(
			runId,
			id,
			pane.name,
			pane.key,
			pane.createdAt,
			`${trackerSessionItemPrefix}${runId}:*`
		) as { state: string; model: string; token?: string } | undefined;
	if (
		row?.state === 'observed' &&
		/^[a-z0-9][a-z0-9._-]{1,79}$/i.test(row.model) &&
		row.model !== 'unknown'
	)
		return { observed: true };
	return row?.token && /^[a-f0-9]{64}$/.test(row.token) ? { token: row.token } : undefined;
}
export function activeWatchdogItem(
	items: TrackerItemReadRepository,
	id: string
): TrackerItem | undefined {
	try {
		const item = items.getStored(id);
		if (!item.deleted && item.status !== 'done' && item.status !== 'ignored') return item;
	} catch {
		return undefined;
	}
	return undefined;
}

const dispatchHeartbeatGrace = 3 * 60_000;

/** One stable alert identity per computer and missed heartbeat, until the launcher recovers. */
export function staleDispatchAlerts(
	runtime: Pick<TrackerNativeRuntimeService, 'store' | 'scheduler' | 'fleetSamples' | 'now'>
) {
	const { store, scheduler, fleetSamples, now } = runtime;
	const reports = (fleetSamples?.() ?? []).flatMap((sample) => {
		const report = trackerMachineSample.safeParse(sample).data;
		return report && report.node !== store.node ? [report] : [];
	});
	const local = { node: store.node, runner: scheduler?.runnerStatus() };
	const checkedAt = now();
	return [...reports, local].flatMap(({ node, runner }) => {
		if (!runner?.enabled || !/^[a-z0-9][a-z0-9._-]*$/i.test(node)) return [];
		const lastTick = Date.parse(runner.last_tick_at ?? '');
		const at = lastTick + dispatchHeartbeatGrace;
		if (!(checkedAt > at)) return [];
		return [
			{
				id: `${node}:${staleDispatchHeartbeatKind}:${at}`,
				item_id: 'scheduler',
				host: node,
				kind: staleDispatchHeartbeatKind,
				identity: String(lastTick),
				reason: `Tracker launch scheduler last completed a tick at ${new Date(lastTick).toISOString()}. Check the dispatch worker and host commands on this computer.`,
				at
			}
		];
	});
}
