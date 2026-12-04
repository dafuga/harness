// @harness-uid u_bl6xl2h4a3
import { trackerHostResume } from './trackerCrashResume';
import { trackerNucWorkRestricted } from '../tracker-machine-service/trackerLaunchPlacement';
import type { WatchdogPane } from '../WatchdogPaneService.types';
import {
	legacyTrackerStartupProbe,
	trackerLegacyExitReceipt,
	trackerLegacySession
} from './trackerLegacyExitReceipt';
import {
	hasManualTrackerPane,
	hostItemMatchesRun,
	retiredTrackerSession,
	trackerHostInventory
} from './trackerHostInventory';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import {
	attemptKey,
	canonicalNode
} from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import type {
	TrackerDispatchEvent,
	TrackerRunReceipt
} from '../../agents-providers/TrackerDispatcherService.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { TrackerReservedStart } from '../TrackerDispatchSchedulerService.types';
import type {
	TrackerHostLaunchContext,
	TrackerHostLaunchPort,
	TrackerHostRoute,
	TrackerHostRunnerOptions,
	TrackerHostSession
} from './trackerHostLaunch.types';
import { trackerHandSession } from '../../../utils/projects-sessions/trackerSessionNames';
import type { TrackerTmuxWindow } from '../../../utils/projects-sessions/trackerSessionNames.types';
import { trackerHostReport, trackerRouteSessionName, withLaunchOrigin } from './trackerHostReport';
import { formatTrackerHostBrief, trackerHostRules, trackerLaunchContext } from './trackerHostBrief';
import { recordedHostEvent } from './trackerHostRunEvents';
import { startTrackerHost } from './trackerHostLaunchPort';
import { trackerCpuBudget } from '../../../utils/projects-sessions/trackerCpuBudget';
import { recordOverdueAlert } from './trackerHostWatchdogAlerts';
import { automaticHostHold } from './trackerQueueAdmission';

const automaticLaunchBlocked = {
	type: 'startup-failed',
	reason: 'automatic launch no longer permitted'
} as const;

export function trackerHostRunner(
	store: TrackerPersistenceService,
	driver: TrackerHostLaunchPort,
	routeFor: TrackerHostRoute,
	options: TrackerHostRunnerOptions = {}
) {
	const { tmux, legacyRunDirectory, now = Date.now, automaticEnabled } = options;
	const items = new TrackerItemReadRepository(store.database, now);
	const node = canonicalNode(store.node, {});
	let inventory = emptyHostInventory();
	const legacySession = legacySessionReader(legacyRunDirectory, () => inventory.sessions);
	const report = trackerHostReport({ store, driver, routeFor, now }, options.verifyCommand);
	const host = { store, driver, tmux, node };
	return {
		runner: {
			async refresh(signal: AbortSignal, runs: readonly TrackerRunReceipt[]) {
				report.retain(runs);
				const refreshed = await refreshTrackerHostInventory({ ...host, runs, now: now() }, signal);
				signal.throwIfAborted();
				inventory = refreshed;
			},
			async start(reservation: TrackerReservedStart, signal: AbortSignal, instructions: string) {
				const item = items.getStored(reservation.run.item_id);
				if (automaticHostHold(store, item, reservation.run, { now, automaticEnabled }))
					return automaticLaunchBlocked;
				const result = await launchApprovedItem(
					{ driver, node, routeFor, store, nucPermit: options.nucPermit },
					{ item, reservation, instructions },
					signal
				);
				signal.throwIfAborted();
				if (result?.type === 'session')
					inventory.sessions.push({ ...result.session, itemId: item.id });
				return withLaunchOrigin(result, routeFor(item), item);
			},
			legacySession,
			confirmLegacyNeverStarted: legacyTrackerStartupProbe(
				driver,
				tmux && legacyRunDirectory,
				() => inventory.panes
			),
			observe: (run: TrackerRunReceipt, key: string, signal: AbortSignal) =>
				report(
					recordedHostEvent(run, { key, ...inventory, items, store, legacySession }),
					run,
					signal
				),
			overdue: (run: TrackerRunReceipt, reason: string) =>
				recordOverdueAlert(store, run, { reason, at: now() }),
			...optionalHostControls(driver)
		},
		sessions: (itemId: string) => itemSessions({ store, items, ...inventory }, itemId)
	};
}

function refreshTrackerHostInventory(
	input: Omit<Parameters<typeof trackerHostInventory>[0], 'keys'>,
	signal: AbortSignal
) {
	return trackerHostInventory({ ...input, keys: input.runs.map(attemptKey) }, signal);
}

function emptyHostInventory() {
	return {
		sessions: [] as TrackerHostSession[],
		panes: [] as WatchdogPane[],
		windows: [] as TrackerTmuxWindow[]
	};
}

/** What the host currently knows about sessions already working on an item. */
function itemSessions(
	{
		store,
		items,
		sessions,
		panes,
		windows
	}: {
		store: TrackerPersistenceService;
		items: TrackerItemReadRepository;
		sessions: readonly TrackerHostSession[];
		panes: readonly WatchdogPane[];
		windows: readonly TrackerTmuxWindow[];
	},
	itemId: string
) {
	return {
		openSession:
			hasManualTrackerPane(panes, itemId) ||
			(windows.length > 0 && trackerHandSession(windows, items.getStored(itemId))),
		activeSessionKeys: activeTrackerSessionKeys(store, sessions, itemId)
	};
}

function legacySessionReader(
	directory: string | undefined,
	sessions: () => readonly TrackerHostSession[]
) {
	const exit = directory ? trackerLegacyExitReceipt(directory) : undefined;
	return (run: TrackerRunReceipt) => exit?.(run) ?? trackerLegacySession(run, sessions());
}

function activeTrackerSessionKeys(
	store: TrackerPersistenceService,
	sessions: readonly TrackerHostSession[],
	itemId: string
): string[] {
	return sessions
		.filter(
			(session) =>
				!session.legacyRunId &&
				session.itemId === itemId &&
				session.state === 'live' &&
				!retiredTrackerSession(store, session)
		)
		.map(({ key }) => key);
}

async function launchApprovedItem(
	{ driver, node, routeFor, store, nucPermit }: TrackerHostLaunchContext,
	{
		item,
		reservation,
		instructions
	}: { item: TrackerItem; reservation: TrackerReservedStart; instructions: string },
	signal: AbortSignal
): Promise<TrackerDispatchEvent | undefined> {
	const route = routeFor(item);
	if (!route || !hostItemMatchesRun(item, reservation.run))
		return {
			type: 'startup-failed',
			reason: 'Tracker launch no longer has an approved execution directory'
		};
	const cpuBudget = trackerCpuBudget(node, item.project ?? item.agent);
	const brief = formatTrackerHostBrief(item, instructions, {
		launch: trackerLaunchContext(store, item, reservation.run, route),
		recovery: reservation.run.launch_source === 'recovery',
		cpuBudget,
		rules: trackerHostRules(store)
	});
	const { run } = reservation;
	if (
		node === 'dcnuc3' &&
		(trackerNucWorkRestricted({ ...item, notes: brief }, undefined, !!nucPermit) ||
			(nucPermit && !(await nucPermit(item.id, run.auto_token, signal))))
	)
		return { type: 'startup-failed', reason: 'Work is outside the configured scope for dcnuc3' };
	return startTrackerHost(
		driver,
		{
			node,
			route,
			reservation,
			cpuBudget,
			resume: trackerHostResume(store, item, reservation.run),
			sessionName: trackerRouteSessionName(item, route),
			brief
		},
		signal
	);
}

function optionalHostControls(driver: TrackerHostLaunchPort) {
	return {
		stop: driver.stop?.bind(driver),
		confirmNeverStarted: driver.confirmNeverStarted?.bind(driver)
	};
}
