// @harness-uid u_bl6xl2h4a3
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';
import { ensureTrackerRunSchema } from '../../../repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { configuredCosExitReceipts } from '../cos-exit-receipt-service/configuredCosExitReceipts';
import { WatchdogIdleService } from '../WatchdogIdleService';
import { WatchdogStartupService } from '../WatchdogStartupService';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { trackerHostSessionCap } from './trackerHostAdmission';
import { watchLaunchRequests } from './trackerWatchLaunchRequests';
import { trackerCosRound } from './trackerCosRound';
import type { TrackerHostEffects } from './nativeTrackerHostEffects.types';
import { staleDispatchAlerts, watchdogSnapshot } from './trackerHostWatchdogState';
import { readTrackerSessionHealth, trackerRecoveryLaunch } from './trackerSessionHealthRuntime';
import { readTrackerSlotState } from './trackerSlotInvariants';
import { trackerTranscriptScan } from './trackerTranscriptScan';
import { trackerWatchdogPort } from './trackerWatchdogPort';
import { trackerContextLimits } from './trackerHandoffTarget';
import { watchHostSessions } from './trackerWatchHostSessions';
import { trackerHubMessageDelivery } from './trackerHubMessages';
import { trackerAnswerDelivery } from './trackerAnswerDelivery';
import { localWatchdogAlerts } from './trackerWatchdogLocalAlerts';
import type { WatchdogSessionScan } from './trackerWatchHostSessions.types';

export function trackerHostWatchdog(
	store: TrackerPersistenceService,
	config: NonNullable<TrackerHostEffects['watchdog']>,
	options: Pick<
		WatchdogSessionScan,
		'now' | 'launch' | 'settle' | 'idleWork' | 'automaticEnabled' | 'slotCap' | 'dispatchAlerts'
	>
) {
	const { now, automaticEnabled } = options;
	const driver = trackerWatchdogPort(config, store.node);
	ensureTrackerRunSchema(store.database);
	const items = new TrackerItemReadRepository(store.database, now);
	const chiefOfStaff = config.chiefOfStaff === true && store.node === 'daniel-primary-mbp';
	const readItems = () => items.list({ status: 'all', limit: -1 });
	let liveSessions = new Set<string>();
	const cos = trackerCosRound(store, driver, {
		now,
		local: () => [
			...localWatchdogAlerts(store, items, now(), liveSessions),
			...(options.dispatchAlerts?.() ?? [])
		]
	});
	const scanTranscripts = trackerTranscriptScan(store, config.transcriptRoots ?? [], now);
	const pollSessions = watchHostSessions(
		{ store, items, driver },
		{ ...options, readItems, roots: config.transcriptRoots }
	);
	const deliverMessages = trackerHubMessageDelivery({ store, driver, now });
	const deliverAnswers = trackerAnswerDelivery(store, driver, now, chiefOfStaff);
	const cosReceipts = configuredCosExitReceipts(store, config, now);
	return {
		alerts: cos.alerts,
		acknowledge: cos.acknowledge,
		chiefOfStaff,
		inspect: inspectHostWatchdog({ store, items, driver }, { ...options, readItems }),
		tick: (signal: AbortSignal) =>
			tickHostWatchdog(signal, {
				store,
				config,
				now,
				automaticEnabled,
				chiefOfStaff,
				cos,
				cosReceipts,
				scanTranscripts,
				pollSessions,
				deliverAnswers,
				deliverMessages,
				setLiveSessions: (sessions) => {
					liveSessions = sessions;
				}
			})
	};
}

async function tickHostWatchdog(
	signal: AbortSignal,
	state: {
		store: TrackerPersistenceService;
		config: NonNullable<TrackerHostEffects['watchdog']>;
		now: () => number;
		automaticEnabled?: () => boolean;
		chiefOfStaff: boolean;
		cos: ReturnType<typeof trackerCosRound>;
		cosReceipts: ReturnType<typeof configuredCosExitReceipts>;
		scanTranscripts: ReturnType<typeof trackerTranscriptScan>;
		pollSessions: ReturnType<typeof watchHostSessions>;
		deliverAnswers: ReturnType<typeof trackerAnswerDelivery>;
		deliverMessages: ReturnType<typeof trackerHubMessageDelivery>;
		setLiveSessions: (sessions: Set<string>) => void;
	}
) {
	const { store, config, now, automaticEnabled, chiefOfStaff, cos, cosReceipts } = state;
	try {
		try {
			if (config.transcriptRoots?.length) await state.scanTranscripts(signal);
			const next = await state.pollSessions(signal);
			if (next) state.setLiveSessions(next);
		} finally {
			// A broken pane scan must not also silence the alerts or the stuck-delivery ask.
			if (cosReceipts && !signal.aborted) await cosReceipts.tick(signal);
			const launchAlert =
				chiefOfStaff && watchLaunchRequests(store, now(), !watchdogLaunchHold(automaticEnabled));
			if (chiefOfStaff && !signal.aborted) await cos.run(signal, launchAlert);
		}
	} finally {
		// Answer delivery checks its own pane, even if the wider watchdog scan fails.
		if (!signal.aborted) await state.deliverAnswers(signal);
	}
	// Last, so a pane that cannot be typed into never holds back the checks above.
	await state.deliverMessages(signal);
}

export function configuredHostWatchdog(
	runtime: Pick<
		TrackerNativeRuntimeService,
		'store' | 'now' | 'dispatch' | 'role' | 'scheduler' | 'fleetSamples'
	>,
	hostEffects?: Pick<TrackerHostEffects, 'watchdog' | 'launch'>,
	automaticEnabled?: () => boolean
) {
	const watchdog = hostEffects?.watchdog;
	if (!watchdog) return undefined;
	const { launch } = hostEffects;
	const { store, now, dispatch, role } = runtime;
	const idleWork =
		role === 'hub' && dispatch ? { dispatch, minutes: watchdog.idleWorkMinutes ?? 120 } : undefined;
	return trackerHostWatchdog(store, watchdog, {
		now,
		launch: trackerRecoveryLaunch(dispatch),
		settle: dispatch,
		automaticEnabled,
		dispatchAlerts: role === 'hub' ? () => staleDispatchAlerts(runtime) : undefined,
		idleWork,
		slotCap: () =>
			runtime.scheduler?.runnerStatus().capacity?.sessionTarget ??
			(launch && 'driver' in launch ? trackerHostSessionCap(store.node, launch) : null)
	});
}

function inspectHostWatchdog(
	{
		store,
		items,
		driver
	}: {
		store: TrackerPersistenceService;
		items: TrackerItemReadRepository;
		driver: TrackerWatchdogPort;
	},
	{
		readItems,
		now,
		automaticEnabled,
		slotCap = null
	}: {
		readItems: () => readonly TrackerItem[];
		now: () => number;
		automaticEnabled?(): boolean;
		slotCap?: number | null | (() => number | null);
	}
) {
	return async (id: string | null, signal: AbortSignal) => {
		const panes = await driver.scan(signal);
		if (!panes) return { computer: store.node, available: false, sessions: [], recovery: [] };
		const rows = readItems();
		const snapshot = watchdogSnapshot(store, rows, panes, now());
		const automaticHold = watchdogLaunchHold(automaticEnabled);
		const item = id ? items.get(id) : undefined;
		const itemId = item?.id;
		const slots = readTrackerSlotState(store, panes, {
			now: snapshot.now,
			cap: typeof slotCap === 'function' ? slotCap() : slotCap
		});
		return {
			computer: store.node,
			available: true,
			context: item ? trackerContextLimits(item.context_limit) : undefined,
			slots: { ...slots.report, violations: slots.violations },
			sessions: new WatchdogIdleService().plan({ ...snapshot, itemId }).actions,
			startup: new WatchdogStartupService().plan({ ...snapshot, itemId }).actions,
			recovery: readTrackerSessionHealth(store, rows, panes, snapshot.now)
				.filter((issue) => !itemId || itemId === issue.item_id)
				.map((issue) =>
					issue.recover && automaticHold
						? {
								...issue,
								recover: false,
								reason: `${issue.reason} Recovery held: ${automaticHold}.`
							}
						: issue
				)
		};
	};
}

function watchdogLaunchHold(enabled?: () => boolean): string | null {
	return enabled?.() === false ? 'automatic launcher disabled' : null;
}
