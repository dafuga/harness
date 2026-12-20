// @harness-uid u_bl6xl2h4a3
import { TrackerHostProcessAdapter } from '../../../adapters/projects-sessions/TrackerHostProcessAdapter';
import { TrackerTmuxAdapter } from '../../../adapters/projects-sessions/TrackerTmuxAdapter';
import { readClaudeCosReceipts } from '../../../adapters/projects-sessions/tracker-tmux-adapter/readClaudeCosReceipt';
import type { TrackerHostEffects } from './nativeTrackerHostEffects.types';
import { watchdogEffectReceipt, watchdogScan } from './trackerHostWatchdogSchema';
import {
	isChiefReviewAlert,
	isCosQuestion,
	staleDispatchHeartbeatKind
} from './trackerCosAlertKinds';
import { trackerReplayFreezeAlertKind } from '../tracker-hub-sync/trackerLandingQueue';
import { urgentQueueAlertKind } from './trackerHostWatchdogAlerts';
import { stallAlertKind } from './trackerStallEvents';
import { readTrackerWatchdogPeer } from './trackerWatchdogPeer';
import { urgentWorkstreamAlertKind } from '../../../utils/projects-sessions/trackerWorkstream';
import { cosSendWindowStart } from '../../../utils/projects-sessions/trackerCosSendWindow';
import type { TrackerTmuxWindow } from '../../../utils/projects-sessions/trackerSessionNames.types';
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';
import type { WatchdogPane } from '../WatchdogPaneService.types';
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';
import type { TrackerChiefChannel } from '../TrackerNotificationService.types';
import { WatchdogPaneService } from '../WatchdogPaneService';
import { chiefReviewEmergency } from './trackerCosDelivery';
import { cosReceiptReference } from './trackerHostCos';
import { cosMessage, plainCosText as plain, selectCosBatch } from './trackerCosMessage';
import {
	channelWatchdogPort,
	deliverWatchdogViaChiefChannel
} from './trackerChiefWatchdogDelivery';

const panes = new WatchdogPaneService();

/** Hand-session names are supporting evidence: a failed listing reads as unknown, never as empty. */
export async function trackerWatchdogWindows(
	driver: TrackerWatchdogPort,
	signal: AbortSignal
): Promise<readonly TrackerTmuxWindow[] | undefined> {
	try {
		return await driver.windows?.(signal);
	} catch {
		return undefined;
	} finally {
		signal.throwIfAborted();
	}
}

const transcriptOnlyPort: TrackerWatchdogPort = {
	scan: async () => null,
	nudge: async () => false,
	send: async () => false
};

export function trackerWatchdogPort(
	config: NonNullable<TrackerHostEffects['watchdog']>,
	node: string,
	chiefChannel?: () => TrackerChiefChannel | undefined
): TrackerWatchdogPort {
	if ('tmux' in config)
		return tmuxPort(
			new TrackerTmuxAdapter({ executable: config.tmux, node }),
			config.chiefOfStaff === true && node === 'daniel-primary-mbp',
			chiefChannel
		);
	if (!('driver' in config)) return channelWatchdogPort(transcriptOnlyPort, chiefChannel);
	const driver = new TrackerHostProcessAdapter(config.driver);
	return {
		async scan(signal) {
			return watchdogScan.parse(await driver.request('watchdog-scan', { node }, signal));
		},
		async nudge(input, signal) {
			return watchdogEffectReceipt.parse(
				await driver.request('watchdog-nudge', { node, ...input }, signal)
			).sent;
		},
		async send(alerts, signal) {
			return watchdogEffectReceipt.parse(
				await driver.request('watchdog-cos', { node, alerts }, signal)
			).sent;
		}
	};
}

const minute = 60_000;
/** One message per half hour, sooner while more alerts than one message holds are waiting. */
const cosInterval = 30 * minute;
const backlogInterval = 2 * minute;

function tmuxPort(
	tmux: TrackerTmuxAdapter,
	chiefOfStaff: boolean,
	chiefChannel?: () => TrackerChiefChannel | undefined
): TrackerWatchdogPort {
	let nextCosTick = 0;
	return {
		selectBatch(alerts) {
			const urgent = chiefOfStaff ? alerts.filter(isPrivateUrgentAlert) : [];
			return selectCosBatch(urgent.length ? urgent : alerts);
		},
		...(chiefOfStaff && { peers: readTrackerWatchdogPeer }),
		close: (input, signal) => tmux.closeIdle(input, signal),
		scan: (signal) => tmux.scan(signal),
		recoverIdleDraft: (pane, signal) => tmux.recoverIdleDraft(pane, signal),
		inventory: (signal) => tmux.inventory(signal),
		windows: (signal) => tmux.windows(signal),
		nudge: (input, signal) => tmux.nudge(input, signal),
		deliver: (input, signal) => deliverToSession(tmux, input, signal),
		async receipts(alerts, signal) {
			const found = await tmux.scan(signal, /^cos$/);
			return readClaudeCosReceipts(
				found.length === 1 ? found[0].cwd : undefined,
				alerts.map((alert) => ({
					id: alert.id,
					line: cosAlertLine(alert),
					reference: cosReceiptReference(alert),
					since: alert.at
				}))
			);
		},
		async send(alerts, signal, queue) {
			const now = Date.now();
			const privateBatch = isPrivateUrgentBatch(chiefOfStaff, alerts);
			if (!privateBatch && !canSendRegularCos(alerts, now, nextCosTick)) return false;
			const sent = await deliverCosAlerts(tmux, chiefChannel?.(), alerts, {
				signal,
				stillCurrent: queue?.stillCurrent
			});
			if (sent && !privateBatch) nextCosTick = now + cosRetryInterval(queue);
			return sent;
		}
	};
}

async function deliverCosAlerts(
	tmux: TrackerTmuxAdapter,
	chief: TrackerChiefChannel | undefined,
	alerts: readonly TrackerWatchdogAlert[],
	{ signal, stillCurrent }: { signal: AbortSignal; stillCurrent?: () => boolean }
) {
	if (chief?.sendAlert) return deliverWatchdogViaChiefChannel(chief, alerts, stillCurrent);
	const found = await tmux.scan(signal, /^cos$/);
	if (found.length !== 1 || stillCurrent?.() === false) return false;
	return tmux.nudge({ pane: found[0], cli: 'claude', message: cosMessage(alerts) }, signal);
}

function isPrivateUrgentBatch(chiefOfStaff: boolean, alerts: readonly TrackerWatchdogAlert[]) {
	return chiefOfStaff && alerts.length > 0 && alerts.every(isPrivateUrgentAlert);
}

function cosRetryInterval(queue?: { backlog?: boolean }) {
	return queue?.backlog ? backlogInterval : cosInterval;
}

function isPrivateUrgentAlert({ kind }: TrackerWatchdogAlert) {
	return (
		kind === stallAlertKind ||
		kind === urgentQueueAlertKind ||
		kind === trackerReplayFreezeAlertKind
	);
}

function canSendRegularCos(alerts: readonly TrackerWatchdogAlert[], now: number, next: number) {
	return cosSendWindowStart(now) !== null && (now >= next || alerts.some(skipsCosTick));
}

/** Decisions and outages cannot wait behind the routine cadence. */
function skipsCosTick(alert: TrackerWatchdogAlert) {
	const { kind, reason } = alert;
	return (
		kind === urgentQueueAlertKind ||
		kind === trackerReplayFreezeAlertKind ||
		kind === 'run-stall' ||
		kind === 'answer-delivery' ||
		kind === 'pane-delivery' ||
		kind === urgentWorkstreamAlertKind ||
		kind === staleDispatchHeartbeatKind ||
		chiefReviewEmergency(kind, reason) ||
		isChiefReviewAlert(kind) ||
		isCosQuestion(alert)
	);
}

/** Rendered rows from before references and the composer budget are used to recover old receipts. */
function cosAlertLine(alert: TrackerWatchdogAlert) {
	return `${cosAlertPrefix(alert, true)}${plain(alert.reason).slice(0, 500)}`;
}

function cosAlertPrefix({ item_id, kind, host }: TrackerWatchdogAlert, includeHost = false) {
	const scheduler = kind === staleDispatchHeartbeatKind;
	const label = scheduler ? 'scheduler' : item_id.slice(0, 6);
	return `[${label}] ${scheduler || includeHost ? `${host}: ` : ''}`;
}

/** Only one pane of exactly that name and owned by this run. */
async function deliverToSession(
	tmux: TrackerTmuxAdapter,
	{
		session,
		message,
		expected,
		waitForIdle,
		observeOnly
	}: Parameters<NonNullable<TrackerWatchdogPort['deliver']>>[0],
	signal: AbortSignal
): ReturnType<NonNullable<TrackerWatchdogPort['deliver']>> {
	if (!/^[A-Za-z0-9._-]{1,100}$/.test(session)) return 'missing';
	const names = new RegExp(`^${session.replace(/[.]/g, '\\.')}$`);
	const found = await tmux.scan(signal, names);
	const [pane] = found;
	if (found.length !== 1 || !matchesAnswerPane(pane, expected)) return 'missing';
	const cli = expected?.cli ?? panes.deliveryPrompt(pane);
	if (!cli) return 'busy';
	const delivery = expected && (observeOnly ? 'observe' : 'submit');
	return tmux.submitNudge({ pane, cli, message, names, delivery, waitForIdle }, signal);
}

function matchesAnswerPane(
	pane: WatchdogPane,
	expected: Parameters<NonNullable<TrackerWatchdogPort['deliver']>>[0]['expected']
) {
	if (!expected) return true;
	const { startedAt, key } = expected;
	return (
		startedAt >= pane.createdAt - 1000 &&
		startedAt <= pane.createdAt + 60_000 &&
		(!key || key === pane.key)
	);
}
