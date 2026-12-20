// @harness-uid u_bl6xl2h4a3
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';
import { ensureTrackerRunSchema } from '../../../repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { WatchdogIdleService } from '../WatchdogIdleService';
import type { WatchdogPane } from '../WatchdogPaneService.types';
import { WatchdogStartupService } from '../WatchdogStartupService';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { trackerHostSessionCap } from './trackerHostAdmission';
import { watchLaunchRequests } from './trackerWatchLaunchRequests';
import { trackerRelayHealthFor } from './trackerRelayHealthFor';
import { trackerCosRound } from './trackerCosRound';
import type { TrackerHostEffects } from './nativeTrackerHostEffects.types';
import {
	readWatchdogAlerts,
	sessionAlertApplies,
	staleDispatchAlerts,
	watchdogSnapshot
} from './trackerHostWatchdogState';
import { readTrackerSessionHealth, trackerRecoveryLaunch } from './trackerSessionHealthRuntime';
import { readTrackerSlotState, slotAlertKinds } from './trackerSlotInvariants';
import { withSlotSummary } from './trackerSlotAlerts';
import { trackerTranscriptScan } from './trackerTranscriptScan';
import { trackerCosInboxKinds, trackerCosInboxRetention } from './trackerCosInbox';
import { stallAlertKind } from './trackerStallEvents';
import { trackerWatchdogPort, trackerWatchdogWindows } from './trackerWatchdogPort';
import { trackerHostWatchdogConfig } from './trackerHostWatchdogConfig';
import { trackerContextLimits } from './trackerHandoffTarget';
import { trackerReplayFreezeAlerts } from '../tracker-hub-sync/trackerLandingQueue';
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';
import { watchHostSessions } from './trackerWatchHostSessions';
import { watchdogItemStates } from './trackerWatchdogItemStates';
import type { WatchdogItemState } from './trackerWatchdogItemStates.types';
import { trackerHubMessageDelivery } from './trackerHubMessages';
import { trackerAnswerDelivery } from './trackerAnswerDelivery';
import type { HostWatchdogOptions } from './trackerWatchHostSessions.types';

const slotAlerts = new Set(['orphan', 'finished', ...slotAlertKinds]);
const recoveryFailures = new Set(['recovery-failed', 'handoff-failed']);
const sessionAlerts = new Set(['idle', 'context', 'overdue', 'startup']);
const needsNoteHistory = ({ status }: Pick<TrackerItem, 'status'>) =>
	status === 'open' || status === 'in_progress';
export function trackerHostWatchdog(
	store: TrackerPersistenceService,
	config: NonNullable<TrackerHostEffects['watchdog']>,
	options: HostWatchdogOptions
) {
	const { now, automaticEnabled, autolaunchPaused } = options;
	const driver = trackerWatchdogPort(config, store.node, options.chiefChannel);
	ensureTrackerRunSchema(store.database);
	const scanTranscripts = trackerTranscriptScan(store, config.transcriptRoots ?? [], now);
	const items = new TrackerItemReadRepository(store.database, now);
	const chiefOfStaff = config.chiefOfStaff === true && store.node === 'daniel-primary-mbp';
	const readItems = () => items.list({ status: 'all', limit: -1 }, now(), needsNoteHistory);
	let liveSessions = new Map<string, WatchdogPane>();
	const relayHealth = chiefOfStaff ? trackerRelayHealthFor(config.relays, now) : undefined;
	const cos = trackerCosRound(store, driver, {
		now,
		local: () => [
			...localAlerts(store, now(), liveSessions),
			...(options.dispatchAlerts?.() ?? []),
			...(relayHealth?.alerts() ?? [])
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
			try {
				try {
					if (config.transcriptRoots?.length) await scanTranscripts(signal);
					liveSessions = (await pollSessions(signal)) ?? liveSessions;
					await relayHealth?.check(signal);
				} finally {
					// A broken pane scan must not also silence the alerts or the stuck-delivery ask.
					const canLaunch = !watchdogLaunchHold(automaticEnabled, autolaunchPaused);
					const launchAlert = chiefOfStaff && watchLaunchRequests(store, now(), canLaunch);
					if (chiefOfStaff && !signal.aborted) await cos.run(signal, launchAlert);
				}
			} finally {
				// Answer delivery checks its own pane, even if the wider watchdog scan fails.
				if (!signal.aborted) await deliverAnswers(signal);
			}
			// Last, so a pane that cannot be typed into never holds back the checks above.
			await deliverMessages(signal);
		}
	};
}
export function configuredHostWatchdog(
	runtime: Pick<
		TrackerNativeRuntimeService,
		'store' | 'now' | 'dispatch' | 'role' | 'scheduler' | 'fleetSamples' | 'duePreview'
	> & { notifications?: TrackerNativeRuntimeService['notifications'] },
	hostEffects?: Pick<TrackerHostEffects, 'watchdog' | 'launch'>,
	automaticEnabled?: () => boolean
) {
	const watchdog = trackerHostWatchdogConfig(hostEffects);
	if (!watchdog) return undefined;
	const launch = hostEffects?.launch;
	const { store, now, dispatch, role, notifications } = runtime;
	const replayAlerts = role === 'hub' ? trackerReplayFreezeAlerts(store, now) : undefined;
	const idleWork =
		role === 'hub' && dispatch ? { dispatch, minutes: watchdog.idleWorkMinutes ?? 120 } : undefined;
	return trackerHostWatchdog(store, watchdog, {
		now,
		launch: trackerRecoveryLaunch(dispatch),
		settle: dispatch,
		automaticEnabled,
		autolaunchPaused: () => runtime.duePreview.due().paused,
		dispatchAlerts: replayAlerts
			? () => [...staleDispatchAlerts(runtime), ...replayAlerts()]
			: undefined,
		chiefChannel: notifications ? () => notifications.chiefChannel() : undefined,
		idleWork,
		slotCap: launch ? trackerHostSessionCap(store.node, launch) : null
	});
}
function localAlerts(
	store: TrackerPersistenceService,
	now: number,
	liveSessions: ReadonlyMap<string, WatchdogPane>
) {
	const active = watchdogItemStates(store.database);
	const open = Object.values(readWatchdogAlerts(store)).filter(
		(alert) => unreadMessage(alert, now) || stillApplies(active, alert, liveSessions)
	);
	return open.map((alert) => withSlotSummary(store, alert));
}
/** A monitor may target a finished or missing item; its message must still be read. */
function unreadMessage({ kind, at }: TrackerWatchdogAlert, now: number) {
	return (
		(kind === stallAlertKind || trackerCosInboxKinds.has(kind)) &&
		now - at < trackerCosInboxRetention
	);
}

function stillApplies(
	active: (id: string) => WatchdogItemState | undefined,
	{ item_id, kind, session, identity }: TrackerWatchdogAlert,
	liveSessions: ReadonlyMap<string, WatchdogPane>
) {
	// A leaked pane or idle run matters whatever its item says.
	if (slotAlerts.has(kind)) return true;
	const item = active(item_id);
	if (sessionAlerts.has(kind))
		return sessionAlertApplies(item, liveSessions.get(String(session)), { kind, identity });
	const rotation = exposureRotationId(kind, identity);
	if (rotation) {
		// The scanner uses the first ten hex digits of its event hash as the rotation item ID.
		return Boolean(active(rotation));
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
		autolaunchPaused,
		slotCap = null
	}: {
		readItems: () => readonly TrackerItem[];
		now: () => number;
		automaticEnabled?(): boolean;
		autolaunchPaused?(): boolean;
		slotCap?: number | null;
	}
) {
	return async (id: string | null, signal: AbortSignal) => {
		const panes = await driver.scan(signal);
		if (!panes) return { computer: store.node, available: false, sessions: [], recovery: [] };
		const windows = await trackerWatchdogWindows(driver, signal);
		const rows = readItems();
		const snapshot = watchdogSnapshot(store, rows, panes, now());
		const automaticHold = watchdogLaunchHold(automaticEnabled, autolaunchPaused);
		const item = id ? items.resolve(id) : undefined;
		const itemId = item?.id;
		const slots = readTrackerSlotState(store, panes, { now: snapshot.now, cap: slotCap });
		return {
			computer: store.node,
			available: true,
			context: item ? trackerContextLimits(Number(item.context_limit) || null) : undefined,
			slots: { ...slots.report, violations: slots.violations },
			sessions: new WatchdogIdleService().plan({ ...snapshot, itemId }).actions,
			startup: new WatchdogStartupService().plan({ ...snapshot, itemId }).actions,
			recovery: readTrackerSessionHealth(store, rows, { panes, now: snapshot.now, windows })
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
function watchdogLaunchHold(enabled?: () => boolean, paused?: () => boolean): string | null {
	if (enabled?.() === false) return 'automatic launcher disabled';
	return paused?.() === true ? 'automatic launch is paused' : null;
}
