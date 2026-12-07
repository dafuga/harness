// @harness-uid u_bl6xl2h4a3
import { trackerStoredSchedulingHold } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchItemFields';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerDispatcherService } from '../../agents-providers/TrackerDispatcherService';
import { finishReportedRuns } from './trackerFinalReports';
import { escalateStrugglingRuns } from './trackerStruggleEscalation';
import { hasPendingCheckerEscalation } from './trackerStruggleSignals';
import { WatchdogIdleService } from '../WatchdogIdleService';
import { WatchdogPaneService } from '../WatchdogPaneService';
import { WatchdogStartupService } from '../WatchdogStartupService';
import type { WatchdogScan } from '../WatchdogPaneService.types';
import { publishTrackerSlotAlerts } from './trackerSlotAlerts';
import { queueIdleWork } from './trackerWatchLaunchRequests';
import { recordStartupAlerts } from './trackerHostWatchdogAlerts';
import { applyIdleDecision } from './trackerHostWatchdogIdle';
import {
	activeWatchdogItem,
	finishObservedRuns,
	watchdogSnapshot
} from './trackerHostWatchdogState';
import { adoptTrackerHandLaunches } from './trackerObservedRuns';
import { watchCodexRateLimits } from './trackerCodexRateLimits';
import { trackerContextHandoffs } from './trackerContextHandoff';
import { sampleTrackerContexts } from './trackerWatchdogContext';
import { recoveryPollInterval, sessionHealthInterval } from './trackerSessionHealth';
import {
	applyTrackerSessionHealth,
	readTrackerSessionHealth,
	recheckTrackerRecovery
} from './trackerSessionHealthRuntime';
import type { TrackerWatchdogLaunch } from './trackerSessionHealth.types';
import type { WatchdogSessionHost, WatchdogSessionScan } from './trackerWatchHostSessions.types';

export function watchHostSessions(hosts: WatchdogSessionHost, options: WatchdogSessionScan) {
	let lastHealthPoll = -Infinity;
	let lastContextPoll = -Infinity;
	return async (signal: AbortSignal) => {
		const now = options.now();
		const urgent = hasPendingCheckerEscalation(hosts.store);
		if (!urgent && now - lastHealthPoll < recoveryPollInterval) return undefined;
		lastHealthPoll = now;
		const sample = now - lastContextPoll >= sessionHealthInterval;
		if (sample) lastContextPoll = now;
		return scanHostSessions(
			hosts,
			{ ...options, roots: sample ? options.roots : undefined },
			signal
		);
	};
}

async function scanHostSessions(
	hosts: WatchdogSessionHost,
	options: WatchdogSessionScan,
	signal: AbortSignal
) {
	const inventory = await hosts.driver.scan(signal);
	signal.throwIfAborted();
	if (!inventory) return new Set<string>();
	const roots = options.roots?.length
		? [...options.roots, join(homedir(), '.gemini', 'antigravity-cli', 'brain')]
		: [];
	const panes = await sampleTrackerContexts(inventory, roots, signal);
	const rows = options.readItems();
	const now = options.now();
	await sampleCodexRateLimits(hosts.store, options, now, signal);
	finishObservedRuns(
		hosts.store,
		new WatchdogIdleService().plan(watchdogSnapshot(hosts.store, rows, panes, now)).abandonRunIds,
		now
	);
	adoptTrackerHandLaunches(hosts.store, rows, panes);
	const snapshot = watchdogSnapshot(hosts.store, rows, panes, now);
	const canLaunch = options.automaticEnabled?.() !== false;
	await inspectHostSessions(
		hosts,
		{
			rows,
			snapshot,
			launch: canLaunch ? options.launch : undefined,
			settle: options.settle,
			stop: options.stop
		},
		signal
	);
	// After settling, so a run the launcher just finished is never reported as idle.
	publishTrackerSlotAlerts(hosts.store, snapshot.panes, {
		now: snapshot.now,
		cap: options.slotCap ?? null
	});
	if (canLaunch && options.idleWork)
		await queueIdleWork(hosts.store, { rows, snapshot, ...options.idleWork }, signal);
	return new Set(panes.filter(({ live }) => live).map(({ name }) => name));
}

async function inspectHostSessions(
	{ store, items, driver }: WatchdogSessionHost,
	{
		rows,
		snapshot,
		launch,
		settle,
		stop
	}: {
		rows: readonly TrackerItem[];
		snapshot: WatchdogScan;
		launch?: TrackerWatchdogLaunch;
		settle?: TrackerDispatcherService;
		stop?: WatchdogSessionScan['stop'];
	},
	signal: AbortSignal
) {
	recordStartupAlerts(store, snapshot, new WatchdogStartupService());
	await applyTrackerSessionHealth(
		store,
		readTrackerSessionHealth(store, rows, snapshot.panes, snapshot.now),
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
	const escalated = await escalateStrugglingRuns(
		{ store, items, driver },
		{ rows, snapshot, launch, settle, stop },
		signal
	);
	const handled = await settleSessions(
		{ store, driver },
		{ snapshot, canRelaunch: Boolean(launch), settle },
		signal
	);
	await applyIdleChecks(
		{ store, items, driver },
		{ snapshot, handled, escalated, settles: Boolean(settle) },
		signal
	);
}

async function applyIdleChecks(
	{ store, items, driver }: WatchdogSessionHost,
	{
		snapshot,
		handled,
		escalated,
		settles
	}: { snapshot: WatchdogScan; handled: Set<string>; escalated: Set<string>; settles: boolean },
	signal: AbortSignal
) {
	const paneService = new WatchdogPaneService();
	for (const decision of new WatchdogIdleService().plan(snapshot).actions) {
		const pane = snapshot.panes.find(({ key }) => key === decision.paneKey);
		if (
			!pane ||
			escalated.has(pane.key) ||
			handled.has(pane.key) ||
			!idleWatchdogItem(activeWatchdogItem(items, decision.id), snapshot.now)
		)
			continue;
		if (paneService.idlePrompt(pane) !== decision.cli) continue;
		await applyIdleDecision({ store, driver, snapshot, settles }, { decision, pane }, signal);
	}
}

/** Panes taken by a context handoff or a finished report get no idle check-in. */
async function settleSessions(
	{ store, driver }: Pick<WatchdogSessionHost, 'store' | 'driver'>,
	{
		snapshot,
		canRelaunch,
		settle
	}: { snapshot: WatchdogScan; canRelaunch: boolean; settle?: TrackerDispatcherService },
	signal: AbortSignal
): Promise<Set<string>> {
	const handoffs = await trackerContextHandoffs(
		store,
		driver,
		{ ...snapshot, canRelaunch },
		signal
	);
	if (!settle) return handoffs;
	const reported = await finishReportedRuns(
		store,
		settle,
		{ scan: snapshot, skip: handoffs },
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

function idleWatchdogItem(item: TrackerItem | undefined, now: number): boolean {
	return item?.status === 'in_progress' && !trackerStoredSchedulingHold(item, now);
}
