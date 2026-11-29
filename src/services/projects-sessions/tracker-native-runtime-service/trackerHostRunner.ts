// @harness-uid u_bl6xl2h4a3
import { isTrackerAwaitingAnswer } from '../../../utils/projects-sessions/isTrackerAwaitingAnswer';
import type { WatchdogPane } from '../WatchdogPaneService.types';
import {
	legacyTrackerStartupProbe,
	trackerLegacyExitReceipt,
	trackerLegacySession
} from './trackerLegacyExitReceipt';
import {
	activeTrackerSessionKeys,
	hasManualTrackerPane,
	trackerHostInventory,
	enrichAttemptInventory
} from './trackerHostInventory';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import {
	attemptKey,
	canonicalNode,
	trackerReminderTitle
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
import type { TrackerManagedInspection } from '../../../adapters/projects-sessions/tracker-tmux-adapter/trackerManagedHostLauncher.types';
import { trackerHandSession } from '../../../utils/projects-sessions/trackerSessionNames';
import type { TrackerTmuxWindow } from '../../../utils/projects-sessions/trackerSessionNames.types';
import { trackerHostReport, trackerRouteSessionName, withLaunchOrigin } from './trackerHostReport';
import { formatTrackerHostBrief, trackerLaunchContext } from './trackerHostBrief';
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
	const { tmux, legacyRunDirectory, now = Date.now } = options;
	const items = new TrackerItemReadRepository(store.database, now);
	const node = canonicalNode(store.node, {});
	let inventory = emptyHostInventory();
	const legacySession = legacySessionReader(legacyRunDirectory, () => inventory.sessions);
	const report = trackerHostReport({ store, driver, routeFor, now }, options.verifyCommand);
	const host = { store, driver, tmux, node };
	const inspectRun = (driver as TrackerHostLaunchPort & Partial<TrackerManagedInspection>)
		.inspectRun;
	const enrich = enrichAttemptInventory({ inspectRun, node, tmux, now }, () => inventory);
	return {
		runner: {
			async refresh(signal: AbortSignal, runs: readonly TrackerRunReceipt[]) {
				report.retain(runs);
				const keys = inspectRun ? [] : runs.map(attemptKey);
				const refreshed = await trackerHostInventory({ ...host, keys, runs, now: now() }, signal);
				signal.throwIfAborted();
				inventory = refreshed;
			},
			start: startHostAttempt(
				{ driver, node, routeFor, store },
				{ ...options, now, items },
				() => inventory.sessions
			),
			legacySession,
			confirmLegacyNeverStarted: legacyTrackerStartupProbe(
				driver,
				tmux && legacyRunDirectory,
				() => inventory.panes
			),
			async observe(run: TrackerRunReceipt, key: string, signal: AbortSignal) {
				await enrich(run, key, signal);
				const evidence = recordedHostEvent(run, { key, ...inventory, items, store, legacySession });
				return report(evidence, run, signal);
			},
			overdue: (run: TrackerRunReceipt, reason: string) =>
				recordOverdueAlert(store, run, { reason, at: now() }),
			...optionalHostControls(driver)
		},
		sessions: (itemId: string) => itemSessions({ store, items, ...inventory }, itemId)
	};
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

function startHostAttempt(
	host: TrackerHostLaunchContext,
	{
		items,
		...options
	}: { now: () => number; automaticEnabled?: () => boolean; items: TrackerItemReadRepository },
	sessions: () => TrackerHostSession[]
) {
	return async (reservation: TrackerReservedStart, signal: AbortSignal, instructions: string) => {
		const item = items.getStored(reservation.run.item_id);
		if (automaticHostHold(host.store, item, reservation.run, options))
			return automaticLaunchBlocked;
		const result = await launchApprovedItem(host, { item, reservation, instructions }, signal);
		signal.throwIfAborted();
		if (result?.type === 'session') sessions().push({ ...result.session, itemId: item.id });
		return withLaunchOrigin(result, host.routeFor(item), item);
	};
}

async function launchApprovedItem(
	{ driver, node, routeFor, store }: TrackerHostLaunchContext,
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
	return startTrackerHost(
		driver,
		{
			node,
			route,
			reservation,
			cpuBudget,
			sessionName: trackerRouteSessionName(item, route),
			brief: formatTrackerHostBrief(item, instructions, {
				launch: trackerLaunchContext(store, item, reservation.run, route),
				recovery: reservation.run.launch_source === 'recovery',
				cpuBudget
			})
		},
		signal
	);
}

function hostItemMatchesRun(item: TrackerItem, run: TrackerRunReceipt) {
	return (
		!item.deleted &&
		['open', 'in_progress'].includes(item.status ?? '') &&
		!isTrackerAwaitingAnswer(item) &&
		(item.kind ?? 'task') === 'task' &&
		!trackerReminderTitle(item.title ?? '') &&
		item.auto === run.auto_token
	);
}

function optionalHostControls(driver: TrackerHostLaunchPort) {
	return {
		stop: driver.stop?.bind(driver),
		confirmNeverStarted: driver.confirmNeverStarted?.bind(driver)
	};
}
