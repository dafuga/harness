// @harness-uid u_bl6xl2h4a3
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';
import { ensureTrackerRunSchema } from '../../../repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { WatchdogIdleService } from '../WatchdogIdleService';
import { WatchdogStartupService } from '../WatchdogStartupService';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { trackerHostSessionCap } from './trackerHostAdmission';
import { watchLaunchRequests } from './trackerWatchLaunchRequests';
import { trackerCosRound } from './trackerCosRound';
import type { TrackerHostEffects } from './nativeTrackerHostEffects.types';
import { localWatchdogAlerts } from './trackerHostWatchdogAlerts';
import { staleDispatchAlerts, watchdogSnapshot } from './trackerHostWatchdogState';
import { readTrackerSessionHealth, trackerRecoveryLaunch } from './trackerSessionHealthRuntime';
import { readTrackerSlotState } from './trackerSlotInvariants';
import { trackerTranscriptScan } from './trackerTranscriptScan';
import { trackerWatchdogPort } from './trackerWatchdogPort';
import { createPullWatchdog, type TrackerPullWatchSource } from './trackerPullWatchdog';
import { watchHostSessions } from './trackerWatchHostSessions';
import { trackerHubMessageDelivery } from './trackerHubMessages';
import { trackerAnswerDelivery } from './trackerAnswerDelivery';
import type { WatchdogSessionScan } from './trackerWatchHostSessions.types';

type PullWatchdogOptions = {
	now: () => number;
	prWatch?: TrackerPullWatchSource;
	hostEffects?: Pick<TrackerHostEffects, 'launch' | 'adapter'>;
	modelStatusFile?: string;
};

function pullWatchdogFor(
	store: TrackerPersistenceService,
	chiefOfStaff: boolean,
	options: PullWatchdogOptions
) {
	if (!chiefOfStaff) return undefined;
	return createPullWatchdog(store, {
		source: options.prWatch,
		hostEffects: options.hostEffects,
		modelStatusFile: options.modelStatusFile,
		now: options.now
	});
}

type TickDeps = {
	hasRoots: boolean;
	scanTranscripts: (signal: AbortSignal) => Promise<void>;
	pollSessions: (signal: AbortSignal) => Promise<Set<string> | undefined>;
	afterScan: (signal: AbortSignal) => Promise<void>;
	deliverAnswers: (signal: AbortSignal) => Promise<void>;
	deliverMessages: (signal: AbortSignal) => Promise<void>;
};

async function executeWatchdogTick(deps: TickDeps, signal: AbortSignal) {
	try {
		try {
			if (deps.hasRoots) await deps.scanTranscripts(signal);
			await deps.pollSessions(signal);
		} finally {
			await deps.afterScan(signal);
		}
	} finally {
		if (!signal.aborted) await deps.deliverAnswers(signal);
	}
	await deps.deliverMessages(signal);
}

export function trackerHostWatchdog(
	store: TrackerPersistenceService,
	config: NonNullable<TrackerHostEffects['watchdog']>,
	options: Pick<
		WatchdogSessionScan,
		'now' | 'launch' | 'settle' | 'idleWork' | 'automaticEnabled' | 'slotCap' | 'dispatchAlerts'
	> &
		Omit<PullWatchdogOptions, 'now'>
) {
	const { now, automaticEnabled } = options;
	const driver = trackerWatchdogPort(config, store.node);
	ensureTrackerRunSchema(store.database);
	const scanTranscripts = trackerTranscriptScan(store, config.transcriptRoots ?? [], now);
	const items = new TrackerItemReadRepository(store.database, now);
	const chiefOfStaff = config.chiefOfStaff === true && store.node === 'daniel-primary-mbp';
	const pollPulls = pullWatchdogFor(store, chiefOfStaff, options);
	const readItems = () => items.list({ status: 'all', limit: -1 });
	let liveSessions = new Set<string>();
	const cos = trackerCosRound(store, driver, {
		now,
		local: () => [
			...localWatchdogAlerts(store, items, now(), liveSessions),
			...(options.dispatchAlerts?.() ?? [])
		]
	});
	const scan = watchHostSessions(
		{ store, items, driver },
		{ ...options, readItems, roots: config.transcriptRoots }
	);
	const deliverMessages = trackerHubMessageDelivery({ store, driver, now });
	const deliverAnswers = trackerAnswerDelivery(store, driver, now, chiefOfStaff);
	return {
		alerts: cos.alerts,
		acknowledge: cos.acknowledge,
		chiefOfStaff,
		inspect: inspectHostWatchdog({ store, items, driver }, { ...options, readItems }),
		tick: (signal: AbortSignal) =>
			executeWatchdogTick(
				{
					hasRoots: Boolean(config.transcriptRoots?.length),
					scanTranscripts,
					pollSessions: async (s) => (liveSessions = (await scan(s)) ?? liveSessions),
					afterScan: async (s) => {
						const pullAlert = pollPulls ? await pollPulls(items, s) : false;
						const hold = !watchdogLaunchHold(automaticEnabled);
						const launchAlert = chiefOfStaff && watchLaunchRequests(store, now(), hold);
						if (chiefOfStaff && !s.aborted) await cos.run(s, Boolean(launchAlert || pullAlert));
					},
					deliverAnswers,
					deliverMessages
				},
				signal
			)
	};
}

export function configuredHostWatchdog(
	runtime: Pick<
		TrackerNativeRuntimeService,
		'store' | 'now' | 'dispatch' | 'role' | 'scheduler' | 'fleetSamples' | 'ladderConfig'
	>,
	options: {
		hostEffects?: Pick<TrackerHostEffects, 'watchdog' | 'launch' | 'adapter'>;
		automaticEnabled?: () => boolean;
		prWatch?: TrackerPullWatchSource;
	}
) {
	const { hostEffects, automaticEnabled, prWatch } = options;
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
		slotCap: launch ? trackerHostSessionCap(store.node, launch) : null,
		prWatch,
		hostEffects,
		modelStatusFile: runtime.ladderConfig?.autolaunch?.modelStatusFile
	});
}

type InspectDeps = {
	store: TrackerPersistenceService;
	items: TrackerItemReadRepository;
	driver: TrackerWatchdogPort;
};
type InspectOptions = {
	readItems: () => readonly TrackerItem[];
	now: () => number;
	automaticEnabled?(): boolean;
	slotCap?: number | null;
};

function inspectHostWatchdog(
	{ store, items, driver }: InspectDeps,
	{ readItems, now, automaticEnabled, slotCap = null }: InspectOptions
) {
	return async (id: string | null, signal: AbortSignal) => {
		const panes = await driver.scan(signal);
		if (!panes) return { computer: store.node, available: false, sessions: [], recovery: [] };
		const rows = readItems();
		const snapshot = watchdogSnapshot(store, rows, panes, now());
		const automaticHold = watchdogLaunchHold(automaticEnabled);
		const itemId = id ? items.resolve(id).id : undefined;
		const slots = readTrackerSlotState(store, panes, { now: snapshot.now, cap: slotCap });
		return {
			computer: store.node,
			available: true,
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
