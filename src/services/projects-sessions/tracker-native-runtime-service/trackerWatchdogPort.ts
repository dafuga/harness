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
import { urgentQueueAlertKind } from './trackerHostWatchdogAlerts';
import { readTrackerWatchdogPeer } from './trackerWatchdogPeer';
import { cosSendWindowStart } from '../../../utils/projects-sessions/trackerCosSendWindow';
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';
import type { WatchdogPane } from '../WatchdogPaneService.types';
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';
import { WatchdogPaneService } from '../WatchdogPaneService';
import { chiefReviewEmergency } from './trackerCosDelivery';
import { cosReceiptReference } from './trackerHostCos';

const panes = new WatchdogPaneService();

const transcriptOnlyPort: TrackerWatchdogPort = {
	scan: async () => null,
	nudge: async () => false,
	send: async () => false
};

export function trackerWatchdogPort(
	config: NonNullable<TrackerHostEffects['watchdog']>,
	node: string
): TrackerWatchdogPort {
	if ('tmux' in config)
		return tmuxPort(
			new TrackerTmuxAdapter({ executable: config.tmux, node }),
			config.chiefOfStaff === true && node === 'daniel-primary-mbp'
		);
	if (!('driver' in config)) return transcriptOnlyPort;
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
		async send(alerts, signal, queue) {
			if (queue?.stillCurrent?.() === false) return false;
			return watchdogEffectReceipt.parse(
				await driver.request('watchdog-cos', { node, alerts }, signal)
			).sent;
		}
	};
}
const minute = 60_000;
/** One message per half hour, sooner while more alerts than one message holds are waiting. */
const cosInterval = 30 * minute;
const backlogInterval = 5 * minute;
/** The 80x24 CoS pane showed about 500 bytes before scrolling. Leave room for wrapping. */
const cosMessageLimit = 450;
const cosBatchLimit = 4;
const cosAlertPreviewLength = 200;
const rowSeparator = ' | ';

/** Group decisions separately and fit complete previews before reducing the batch. */
function selectCosBatch(alerts: readonly TrackerWatchdogAlert[]) {
	if (!alerts.length) return [];
	const batch = [alerts[0]];
	const question = isCosQuestion(alerts[0]);
	for (const alert of alerts.slice(1, cosBatchLimit)) {
		if (isCosQuestion(alert) !== question) break;
		if (Buffer.byteLength(cosSummary([...batch, alert])) > cosMessageLimit) break;
		batch.push(alert);
	}
	return batch;
}
function cosMessage(alerts: readonly TrackerWatchdogAlert[]) {
	const slots = new Map(
		alerts.flatMap(({ host, slots }) => (slots ? [[host, plain(slots)] as const] : []))
	);
	const lines = [...slots].map(([host, line]) => `${host}: ${line}`);
	const counts = [...slots].map(([host, line]) => `${host}: ${line.split(/[:.] /, 1)[0]}`);
	const free = cosMessageLimit - Buffer.byteLength(cosSummary(alerts, 0));
	const suffix = lines.length
		? ([lines, counts]
				.map((rows) => ` || Slots by computer: ${rows.join(' || ')}`)
				.find((text) => Buffer.byteLength(text) <= free) ?? '')
		: '';
	const message = cosSummary(alerts) + suffix;
	if (Buffer.byteLength(message) <= cosMessageLimit) return message;
	return cosSummary(alerts, cosMessageLimit - Buffer.byteLength(suffix)) + suffix;
}
function plain(text: string) {
	return text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ');
}
function tmuxPort(tmux: TrackerTmuxAdapter, chiefOfStaff: boolean): TrackerWatchdogPort {
	let nextCosTick = 0;
	return {
		selectBatch: selectCosBatch,
		...(chiefOfStaff && { peers: readTrackerWatchdogPeer }),
		close: (input, signal) => tmux.closeIdle(input, signal),
		scan: (signal) => tmux.scan(signal),
		inventory: (signal) => tmux.inventory(signal),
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
			if (cosSendWindowStart(now) === null) return false;
			if (now < nextCosTick && !alerts.some(skipsCosTick)) return false;
			const panes = await tmux.scan(signal, /^cos$/);
			if (panes.length !== 1) return false;
			const message = cosMessage(alerts);
			const stillCurrent = () =>
				cosSendWindowStart(Date.now()) !== null && queue?.stillCurrent?.() !== false;
			const sent = await tmux.nudge(
				{ pane: panes[0], cli: 'claude', message, stillCurrent },
				signal
			);
			if (sent) nextCosTick = now + (queue?.backlog ? backlogInterval : cosInterval);
			return sent;
		}
	};
}
/** Decisions and outages cannot wait behind the routine cadence. */
function skipsCosTick(alert: TrackerWatchdogAlert) {
	const { kind, reason } = alert;
	return (
		kind === urgentQueueAlertKind ||
		kind === staleDispatchHeartbeatKind ||
		chiefReviewEmergency(kind, reason) ||
		isChiefReviewAlert(kind) ||
		isCosQuestion(alert)
	);
}

function cosSummary(alerts: readonly TrackerWatchdogAlert[], budget = Infinity) {
	const now = Date.now();
	const references = alerts.map(cosReceiptReference).join(',');
	const prefix =
		'Tracker watchdog alerts for Chief of Staff. Review these items. ' +
		`Watchdog receipts: ${references} || `;
	const labels = alerts.map(
		(alert) => `${cosAlertPrefix(alert)}(age ${Math.floor(Math.max(0, now - alert.at) / minute)}m) `
	);
	const available = budget - Buffer.byteLength(prefix + labels.join(rowSeparator));
	const previewBytes = Math.max(0, Math.floor(available / alerts.length));
	const rows = alerts.map(({ reason }, index) => {
		const preview = Array.from(plain(reason).trim()).slice(0, cosAlertPreviewLength).join('');
		return labels[index] + fitCosPreview(preview, previewBytes);
	});
	return prefix + rows.join(rowSeparator);
}

function fitCosPreview(summary: string, budget: number) {
	if (Buffer.byteLength(summary) <= budget) return summary;
	// Remove any partial UTF-8 character at the composer boundary.
	return Buffer.from(summary)
		.subarray(0, budget)
		.toString('utf8')
		.replace(/\uFFFD$/u, '');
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

/** Only one pane of exactly that name, and only while its prompt is empty and waiting. */
async function deliverToSession(
	tmux: TrackerTmuxAdapter,
	{
		session,
		message,
		expected,
		stillCurrent
	}: Parameters<NonNullable<TrackerWatchdogPort['deliver']>>[0],
	signal: AbortSignal
): Promise<'delivered' | 'busy' | 'missing'> {
	if (!/^[A-Za-z0-9._-]{1,100}$/.test(session)) return 'missing';
	const names = new RegExp(`^${session.replace(/[.]/g, '\\.')}$`);
	const found = await tmux.scan(signal, names);
	const [pane] = found;
	if (found.length !== 1 || !matchesAnswerPane(pane, expected)) return 'missing';
	const cli = panes.idlePrompt(pane);
	if (!cli || (expected && expected.cli !== cli)) return 'busy';
	return (await tmux.nudge({ pane, cli, message, names, stillCurrent }, signal))
		? 'delivered'
		: 'busy';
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
