// @harness-uid u_bl6xl2h4a3
import { isTrackerAwaitingAnswer } from '../../../utils/projects-sessions/isTrackerAwaitingAnswer';
import { trackerStoredSchedulingHold } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchItemFields';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { WatchdogPane, WatchdogScan } from '../WatchdogPaneService.types';
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';
import { isAddressedTrackerCli } from './trackerPaneDeliveryAttempt';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from './trackerHostWatchdogState';
import {
	readStallGit,
	readStallPull,
	stalledRunWait,
	stallProgressNotes
} from './trackerRunStallProgress';

const minute = 60_000;
const stalledKind = 'run-stall';
const metaKey = 'tracker_run_stalls';
type Running = {
	id: number;
	itemId: string;
	cli: string;
	tmux: string;
	startedAt: number;
	paneKey: string | null;
};
type Progress = {
	at: number;
	commit?: string;
	pushed?: string;
	pull?: string;
	pullPolledAt?: number;
	nudged?: boolean;
};
type StallTarget = { run: Running; item: TrackerItem; pane: WatchdogPane };

export async function watchTrackerRunStalls(
	{ store, driver }: { store: TrackerPersistenceService; driver: TrackerWatchdogPort },
	{ rows, snapshot }: { rows: readonly TrackerItem[]; snapshot: WatchdogScan },
	signal: AbortSignal
) {
	const saved = JSON.parse(store.getMeta(metaKey) ?? '{}') as Record<string, Progress>;
	const current: Record<string, Progress> = {};
	const active = new Set<string>();
	for (const target of stallTargets(store, rows, snapshot)) {
		signal.throwIfAborted();
		const { run, item } = target;
		const key = String(run.id);
		const prior = saved[key] ?? { at: run.startedAt };
		const progress = await updateProgress(target, prior, snapshot.now, signal);
		current[key] = progress;
		const wait = stallWait(target);
		if (!wait.known && !overdue(item, progress.at, snapshot.now)) continue;
		active.add(item.id);
		recordStall(store, target, { at: snapshot.now, progress, wait });
		if (progress.nudged || !driver.deliver) continue;
		progress.nudged = true;
		store.writeMeta({ [metaKey]: JSON.stringify({ ...saved, ...current }) });
		await promptStalledRun(driver.deliver, { run, pane: target.pane, at: progress.at }, signal);
	}
	if (JSON.stringify(saved) !== JSON.stringify(current))
		store.writeMeta({ [metaKey]: JSON.stringify(current) });
	clearStallAlerts(store, active);
}

function overdue(item: TrackerItem, at: number, now: number) {
	const minutes = item.priority === 'urgent' || item.chased_at ? 15 : 30;
	return now - at >= minutes * minute;
}

function stallTargets(
	store: TrackerPersistenceService,
	rows: readonly TrackerItem[],
	{ panes, now }: WatchdogScan
): StallTarget[] {
	const runs = store.database
		.prepare(
			`SELECT r.id, r.item_id AS itemId, r.cli, r.tmux, r.started_at AS startedAt,
		coalesce(r.watch_pane, json_extract(m.v, '$.hostSessionId')) AS paneKey
		FROM runs r LEFT JOIN meta m ON m.k = 'harness_dispatch_run:' || r.id
		WHERE r.state IN ('running','observed','verifying') AND r.tmux IS NOT NULL AND r.started_at IS NOT NULL`
		)
		.all() as Running[];
	const items = new Map(rows.map((item) => [item.id, item]));
	return runs.flatMap((run) => {
		const item = items.get(run.itemId);
		if (
			item?.status !== 'in_progress' ||
			item.deleted ||
			isTrackerAwaitingAnswer(item) ||
			trackerStoredSchedulingHold(item, now)
		)
			return [];
		const matched = panes.filter((pane) => ownsStalledPane(run, pane));
		return matched.length === 1 ? [{ run, item, pane: matched[0] }] : [];
	});
}

function ownsStalledPane(run: Running, pane: WatchdogPane) {
	return (
		pane.live &&
		pane.name === run.tmux &&
		run.startedAt >= pane.createdAt - 1_000 &&
		run.startedAt <= pane.createdAt + minute &&
		(!run.paneKey?.includes(':%') || run.paneKey === pane.key)
	);
}

async function updateProgress(
	{ item, pane }: StallTarget,
	prior: Progress,
	now: number,
	signal: AbortSignal
): Promise<Progress> {
	const { last } = stallProgressNotes(item);
	const updated = {
		...prior,
		at: Math.min(now, Math.max(prior.at, last ? Date.parse(last.at) : 0))
	};
	const git = await readStallGit(pane.cwd, signal);
	if (!git) return updated;
	if (git.commit !== prior.commit)
		updated.at = Math.max(updated.at, Math.min(now, git.committedAt));
	if (prior.pushed !== git.pushed && git.pushed) updated.at = prior.commit ? now : updated.at;
	updated.commit = git.commit;
	updated.pushed = git.pushed ?? prior.pushed;
	await refreshPullProgress(updated, { cwd: pane.cwd, branch: git.branch, now }, signal);
	return updated;
}

async function refreshPullProgress(
	progress: Progress,
	{ cwd, branch, now }: { cwd?: string; branch?: string; now: number },
	signal: AbortSignal
) {
	if (!cwd || !branch || now - (progress.pullPolledAt ?? -Infinity) < 5 * minute) return;
	const first = progress.pullPolledAt === undefined;
	progress.pullPolledAt = now;
	const pull = await readStallPull(cwd, branch, signal);
	if (!pull || progress.pull === pull) return;
	if (!first) progress.at = now;
	progress.pull = pull;
}

function stallWait({ item, pane }: StallTarget) {
	const { last, check } = stallProgressNotes(item);
	return stalledRunWait(last, check, pane.screen);
}

function recordStall(
	store: TrackerPersistenceService,
	{ item, run }: StallTarget,
	{
		at,
		progress,
		wait
	}: { at: number; progress: Progress; wait: ReturnType<typeof stalledRunWait> }
) {
	const last = new Date(progress.at).toISOString();
	recordWatchdogAlert(
		store,
		{
			itemId: item.id,
			kind: stalledKind,
			session: run.tmux,
			identity: `${run.id}:${progress.at}`,
			reason: `Run #${run.id} for item ${item.id} is ${wait.detail}. Last progress ${last}.`
		},
		at
	);
}

async function promptStalledRun(
	deliver: NonNullable<TrackerWatchdogPort['deliver']>,
	{ run, pane, at }: { run: Running; pane: WatchdogPane; at: number },
	signal: AbortSignal
) {
	if (!isAddressedTrackerCli(run.cli)) return;
	await deliver(
		{
			session: pane.name,
			expected: { cli: run.cli, key: pane.key, startedAt: run.startedAt },
			message: `Tracker watchdog for item ${run.itemId}, run #${run.id}. Last progress ${new Date(at).toISOString()}. Keep working. For Harness PRs, use the standing landing route in your brief if a known main breakage or CI billing blocks the check. Flag the exact blocker only if no authorized work remains.`
		},
		signal
	).catch(() => undefined);
	signal.throwIfAborted();
}

function clearStallAlerts(store: TrackerPersistenceService, active: ReadonlySet<string>) {
	const alerts = Object.entries(readWatchdogAlerts(store));
	const retained = alerts.filter(
		([, alert]) => alert.kind !== stalledKind || active.has(alert.item_id)
	);
	if (alerts.length !== retained.length)
		store.writeMeta({ watchdog_alerts: JSON.stringify(Object.fromEntries(retained)) });
}
