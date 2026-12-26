// @harness-uid u_bl6xl2h4a3
import { withClearedContext } from './trackerContextResumeState';
import { awakeScan, unpausedIssues } from '../tracker-node-service/agent-pause/pausedRuns';
import { trackerStoredSchedulingHold } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchItemFields';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerDispatcherService } from '../../agents-providers/TrackerDispatcherService';
import { watchTrackerRunStalls } from './trackerRunStalls';
import { finishReportedRuns } from './trackerFinalReports';
import { WatchdogIdleService } from '../WatchdogIdleService';
import { WatchdogPaneService } from '../WatchdogPaneService';
import { WatchdogStartupService } from '../WatchdogStartupService';
import type { WatchdogPane, WatchdogScan } from '../WatchdogPaneService.types';
import { hasPendingTrackerAnswer } from './trackerAnswerDelivery';
import { publishTrackerSlotAlerts } from './trackerSlotAlerts';
import { queueIdleWork } from './trackerQueueIdleWork';
import { recordStartupAlerts } from './trackerHostWatchdogAlerts';
import { applyIdleDecision, resumeIdleSessions } from './trackerHostWatchdogIdle';
import { watchIdleCodexDrafts } from './trackerIdleCodexDrafts';
import {
	activeWatchdogItem,
	finishObservedRuns,
	watchdogSnapshot
} from './trackerHostWatchdogState';
import { adoptTrackerHandLaunches } from './trackerObservedRuns';
import { watchCodexRateLimits } from './trackerCodexRateLimits';
import { trackerContextHandoffs } from './trackerContextHandoff';
import { sampleTrackerContexts } from './trackerWatchdogContext';
import { trackerPendingWakeup, type TrackerWakeupCheck } from './trackerPendingWakeup';
import { recoveryPollInterval, sessionHealthInterval } from './trackerSessionHealth';
import {
	applyTrackerSessionHealth,
	readTrackerSessionHealth,
	recheckTrackerRecovery
} from './trackerSessionHealthRuntime';
import type { TrackerWatchdogLaunch } from './trackerSessionHealth.types';
import { recordLiveTmuxSessions } from './trackerExpectedWait';
import { trackerWatchdogWindows } from './trackerWatchdogPort';
import type { WatchdogSessionHost, WatchdogSessionScan } from './trackerWatchHostSessions.types';

export function watchHostSessions(hosts: WatchdogSessionHost, options: WatchdogSessionScan) {
	let lastHealthPoll = -Infinity;
	let lastContextPoll = -Infinity;
	return async (signal: AbortSignal) => {
		const now = options.now();
		if (now - lastHealthPoll < recoveryPollInterval) return undefined;
		lastHealthPoll = now;
		const sample = now - lastContextPoll >= sessionHealthInterval;
		if (sample) lastContextPoll = now;
		const waking = trackerPendingWakeup(options.roots ?? [], now, signal);
		const roots = sample ? options.roots : undefined;
		return scanHostSessions(hosts, { ...options, roots }, { waking, signal });
	};
}

async function scanHostSessions(
	hosts: WatchdogSessionHost,
	options: WatchdogSessionScan,
	{ waking, signal }: { waking: TrackerWakeupCheck; signal: AbortSignal }
) {
	const inventory = await hosts.driver.scan(signal);
	signal.throwIfAborted();
	if (!inventory) return new Map<string, WatchdogPane>();
	const brain = join(homedir(), '.gemini', 'antigravity-cli', 'brain');
	const roots = options.roots?.length ? [...options.roots, brain] : [];
	const panes = await sampleTrackerContexts(
		withClearedContext(hosts.store, inventory),
		roots,
		signal,
		brain
	);
	const rows = options.readItems(panes.map(({ name }) => name));
	const now = options.now();
	await sampleCodexRateLimits(hosts.store, options, now, signal);
	finishObservedRuns(
		hosts.store,
		new WatchdogIdleService().plan(watchdogSnapshot(hosts.store, rows, panes, now)).abandonRunIds,
		now
	);
	adoptTrackerHandLaunches(hosts.store, rows, panes);
	const snapshot = watchdogSnapshot(hosts.store, rows, panes, now);
	const canLaunch = canLaunchWatchdog(options);
	await inspectHostSessions(
		hosts,
		{
			rows,
			snapshot,
			launch: canLaunch ? options.launch : undefined,
			settle: options.settle,
			waking
		},
		signal
	);
	await watchTrackerRunStalls(hosts, { rows, snapshot: awakeScan(hosts.store, snapshot) }, signal);
	// After settling, so a run the launcher just finished is never reported as idle.
	publishTrackerSlotAlerts(hosts.store, snapshot.panes, {
		now: snapshot.now,
		cap: options.slotCap ?? null
	});
	if (canLaunch && options.idleWork)
		await queueIdleWork(hosts.store, { rows, snapshot, ...options.idleWork }, signal);
	return new Map(panes.filter(({ live }) => live).map((pane) => [pane.name, pane]));
}

async function inspectHostSessions(
	{ store, items, driver }: WatchdogSessionHost,
	input: {
		rows: readonly TrackerItem[];
		snapshot: WatchdogScan;
		launch?: TrackerWatchdogLaunch;
		settle?: TrackerDispatcherService;
		waking: TrackerWakeupCheck;
	},
	signal: AbortSignal
) {
	const { rows, snapshot, launch, settle, waking } = input;
	recordStartupAlerts(store, snapshot, new WatchdogStartupService());
	await watchIdleCodexDrafts(store, driver, snapshot, signal);
	const windows = await trackerWatchdogWindows(driver, signal);
	signal.throwIfAborted();
	recordLiveTmuxSessions(store, snapshot.panes, windows, snapshot.now);
	await applyTrackerSessionHealth(
		store,
		unpausedIssues(store, readTrackerSessionHealth(store, rows, { ...snapshot, windows })),
		{
			now: snapshot.now,
			items: rows,
			launch:
				launch &&
				((item, attempt) =>
					recheckTrackerRecovery(
						{ store, driver, signal },
						item,
						(current) => launch(current, attempt),
						snapshot.now
					))
		},
		signal
	);
	const handled = await settleSessions(
		{ store, driver, items },
		{ snapshot: awakeScan(store, snapshot), canRelaunch: Boolean(launch), settle, waking },
		signal
	);
	const paneService = new WatchdogPaneService();
	for (const decision of new WatchdogIdleService().plan(awakeScan(store, snapshot)).actions) {
		const pane = snapshot.panes.find(({ key }) => key === decision.paneKey);
		if (
			!pane ||
			handled.has(pane.key) ||
			hasPendingTrackerAnswer(store, decision.id) ||
			!idleWatchdogItem(activeWatchdogItem(items, decision.id), snapshot.now)
		)
			continue;
		if (paneService.idlePrompt(pane) !== decision.cli || (await waking(pane))) continue;
		const host = { store, driver, snapshot, settles: Boolean(settle) };
		await applyIdleDecision(host, { decision, pane }, signal);
	}
}

/** Handoffs, resumed waits and finished reports take precedence over a generic idle check-in. */
async function settleSessions(
	{ store, driver, items }: WatchdogSessionHost,
	{
		snapshot,
		canRelaunch,
		settle,
		waking
	}: {
		snapshot: WatchdogScan;
		canRelaunch: boolean;
		settle?: TrackerDispatcherService;
		waking: TrackerWakeupCheck;
	},
	signal: AbortSignal
): Promise<Set<string>> {
	const handoffs = await trackerContextHandoffs(
		store,
		driver,
		{ ...snapshot, canRelaunch },
		signal
	);
	await resumeIdleSessions({ store, driver, items }, snapshot, handoffs, signal);
	if (!settle) return handoffs;
	const reported = await finishReportedRuns(
		store,
		settle,
		{ scan: snapshot, skip: handoffs, waking },
		signal
	);
	return new Set([...handoffs, ...reported]);
}

function sampleCodexRateLimits(
	store: WatchdogSessionHost['store'],
	options: WatchdogSessionScan,
	now: number,
	signal: AbortSignal
) {
	const logRoots = options.roots?.length ? options.roots : undefined;
	return watchCodexRateLimits(store, { now, ...(logRoots && { logRoots }), signal }).catch(
		() => {}
	);
}

function canLaunchWatchdog(
	options: Pick<WatchdogSessionScan, 'automaticEnabled' | 'autolaunchPaused'>
) {
	return options.automaticEnabled?.() !== false && options.autolaunchPaused?.() !== true;
}

function idleWatchdogItem(item: TrackerItem | undefined, now: number): boolean {
	return (
		item?.status === 'in_progress' &&
		item.confirm !== 'deploy' &&
		!trackerStoredSchedulingHold(item, now)
	);
}
