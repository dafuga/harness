// @harness-uid u_bl6xl2h4a3
import { ensureTrackerRunSchema } from '../../../repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { trackerHostSessionCap } from './trackerHostAdmission';
import { watchLaunchRequests } from './trackerWatchLaunchRequests';
import { trackerCosRound } from './trackerCosRound';
import type { TrackerHostEffects } from './nativeTrackerHostEffects.types';
import {
	activeWatchdogItem,
	readWatchdogAlerts,
	staleDispatchAlerts
} from './trackerHostWatchdogState';
import { trackerRecoveryLaunch } from './trackerSessionHealthRuntime';
import { slotAlertKinds } from './trackerSlotInvariants';
import { withSlotSummary } from './trackerSlotAlerts';
import { trackerTranscriptScan } from './trackerTranscriptScan';
import { inspectHostWatchdog, watchdogLaunchHold } from './trackerHostWatchdogInspect';
import { trackerCosInboxKinds, trackerCosInboxRetention } from './trackerCosInbox';
import { trackerWatchdogPort } from './trackerWatchdogPort';
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';
import { watchHostSessions } from './trackerWatchHostSessions';
import { trackerHubMessageDelivery } from './trackerHubMessages';
import { trackerAnswerDelivery } from './trackerAnswerDelivery';
import type { WatchdogSessionScan } from './trackerWatchHostSessions.types';

const slotAlerts = new Set(['orphan', 'finished', ...slotAlertKinds]);
const recoveryFailures = new Set(['recovery-failed', 'handoff-failed']);
const sessionAlerts = new Set(['idle', 'context', 'overdue', 'startup']);

type TrackerHostWatchdogOptions = Pick<
	WatchdogSessionScan,
	| 'now'
	| 'launch'
	| 'settle'
	| 'stop'
	| 'idleWork'
	| 'automaticEnabled'
	| 'slotCap'
	| 'dispatchAlerts'
>;

export function trackerHostWatchdog(
	store: TrackerPersistenceService,
	config: NonNullable<TrackerHostEffects['watchdog']>,
	options: TrackerHostWatchdogOptions
) {
	const { now, automaticEnabled } = options;
	const driver = trackerWatchdogPort(config, store.node);
	ensureTrackerRunSchema(store.database);
	const scanTranscripts = trackerTranscriptScan(store, config.transcriptRoots ?? [], now);
	const items = new TrackerItemReadRepository(store.database, now);
	const chiefOfStaff = config.chiefOfStaff === true && store.node === 'daniel-primary-mbp';
	const readItems = () => items.list({ status: 'all', limit: -1 });
	const liveSessions = new Set<string>();
	const cos = trackerCosRound(store, driver, {
		now,
		local: () => [
			...localAlerts(store, items, now(), liveSessions),
			...(options.dispatchAlerts?.() ?? [])
		]
	});
	const pollSessions = watchHostSessions(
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
		async tick(signal: AbortSignal) {
			await runWatchdogTick(
				{
					store,
					config,
					now,
					automaticEnabled,
					scanTranscripts,
					pollSessions,
					cos,
					deliverMessages,
					deliverAnswers,
					chiefOfStaff,
					liveSessions
				},
				signal
			);
		}
	};
}

export function configuredHostWatchdog(
	runtime: Pick<
		TrackerNativeRuntimeService,
		'store' | 'now' | 'dispatch' | 'role' | 'scheduler' | 'fleetSamples'
	>,
	hostEffects?: Pick<TrackerHostEffects, 'watchdog' | 'launch'>,
	automaticEnabled?: () => boolean,
	stop?: WatchdogSessionScan['stop']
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
		stop,
		automaticEnabled,
		dispatchAlerts: role === 'hub' ? () => staleDispatchAlerts(runtime) : undefined,
		idleWork,
		slotCap: launch ? trackerHostSessionCap(store.node, launch) : null
	});
}

function localAlerts(
	store: TrackerPersistenceService,
	items: TrackerItemReadRepository,
	now: number,
	liveSessions: ReadonlySet<string>
) {
	const open = Object.values(readWatchdogAlerts(store)).filter(
		(alert) => unreadMessage(alert, now) || stillApplies(items, alert, liveSessions)
	);
	return open.map((alert) => withSlotSummary(store, alert));
}

/** A monitor may target a finished or missing item; its message must still be read. */
function unreadMessage({ kind, at }: TrackerWatchdogAlert, now: number) {
	return trackerCosInboxKinds.has(kind) && now - at < trackerCosInboxRetention;
}

function stillApplies(
	items: TrackerItemReadRepository,
	{ item_id, kind, session, identity }: TrackerWatchdogAlert,
	liveSessions: ReadonlySet<string>
) {
	// A leaked pane or idle run matters whatever its item says.
	if (slotAlerts.has(kind)) return true;
	const item = activeWatchdogItem(items, item_id);
	if (sessionAlerts.has(kind))
		return item?.status === 'in_progress' && liveSessions.has(String(session));
	const rotation = exposureRotationId(kind, identity);
	if (rotation) {
		// The scanner uses the first ten hex digits of its event hash as the rotation item ID.
		return Boolean(activeWatchdogItem(items, rotation));
	}
	if (recoveryFailures.has(kind))
		return item?.status === 'blocked' && item.blocked_reason?.startsWith('Tracker recovery:');
	return Boolean(item);
}

function exposureRotationId(kind: string, identity: string) {
	if (kind.startsWith('credential exposure:') && /^[a-f0-9]{64}:\d+$/.test(identity))
		return identity.slice(0, 10);
	return undefined;
}

async function runWatchdogTick(
	state: {
		store: TrackerPersistenceService;
		config: NonNullable<TrackerHostEffects['watchdog']>;
		now: () => number;
		automaticEnabled?: () => boolean;
		scanTranscripts: (signal: AbortSignal) => Promise<unknown>;
		pollSessions: (signal: AbortSignal) => Promise<Set<string> | undefined>;
		cos: ReturnType<typeof trackerCosRound>;
		deliverMessages: (signal: AbortSignal) => Promise<void>;
		deliverAnswers: (signal: AbortSignal) => Promise<void>;
		chiefOfStaff: boolean;
		liveSessions: Set<string>;
	},
	signal: AbortSignal
): Promise<void> {
	try {
		try {
			if (state.config.transcriptRoots?.length) await state.scanTranscripts(signal);
			const next = await state.pollSessions(signal);
			if (next) {
				state.liveSessions.clear();
				for (const name of next) state.liveSessions.add(name);
			}
		} finally {
			const launchAlert =
				state.chiefOfStaff &&
				watchLaunchRequests(state.store, state.now(), !watchdogLaunchHold(state.automaticEnabled));
			if (state.chiefOfStaff && !signal.aborted) await state.cos.run(signal, launchAlert);
		}
	} finally {
		if (!signal.aborted) await state.deliverAnswers(signal);
	}
	await state.deliverMessages(signal);
}
