// @harness-uid u_bl6xl2h4a3
import { createHash } from 'node:crypto';
import { WatchdogPaneService } from '../WatchdogPaneService';
import type { WatchdogPane } from '../WatchdogPaneService.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { contextAlert } from './trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from './trackerHostWatchdogState';
import { sessionHealthInterval } from './trackerSessionHealth';
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';
import type {
	TrackerCompactionAttempts,
	TrackerHandoffTarget
} from './trackerWatchdogContext.types';

const panes = new WatchdogPaneService();
const attemptLimit = 2;
/** A pane that was printing a moment ago may be between two tool calls. */
const quietFor = 60_000;
/** Older attempts belong to an earlier time over the limit, so the count starts again. */
const attemptsExpire = 3 * sessionHealthInterval;

/**
 * Claude cannot compact itself, so type `/compact` into its idle prompt. Chief of Staff hears of
 * it only when two tries leave the session over the limit.
 */
export async function compactClaudeContext(
	host: { store: TrackerPersistenceService; driver: TrackerWatchdogPort; now: number },
	target: TrackerHandoffTarget,
	signal: AbortSignal
): Promise<void> {
	const { store, driver, now } = host;
	const { pane, id } = target;
	const key = compactionKey(pane);
	const previous = readAttempts(store, key, now);
	if (previous && now - previous.at < sessionHealthInterval) return;
	if (previous && previous.tries >= attemptLimit) {
		contextAlert(
			store,
			target,
			now,
			'Tracker typed /compact twice and it did not bring the context down. Chief of Staff should check the session.'
		);
		return;
	}
	if (!idleClaudePane(pane, now)) return;
	// Recorded first: a lost reply must not type the command twice in one interval.
	store.writeMeta({ [key]: JSON.stringify({ at: now, tries: (previous?.tries ?? 0) + 1 }) });
	const { name, activity, createdAt, x, y } = pane;
	const sent = await driver.nudge(
		{
			id: key,
			itemId: id,
			cli: 'claude',
			message: '/compact',
			pane: { key: pane.key, name, activity, createdAt, x, y }
		},
		signal
	);
	if (sent)
		store.appendLocal({
			itemId: id,
			fields: { 'note+': `watchdog typed /compact into idle session ${name} on ${store.node}` }
		});
}

/** The session is back under the limit: forget the tries and withdraw any alert about them. */
export function clearContextCompaction(store: TrackerPersistenceService, pane: WatchdogPane) {
	if (store.getMeta(compactionKey(pane))) withdrawContextAlerts(store, pane);
}

export function withdrawContextAlerts(store: TrackerPersistenceService, pane: WatchdogPane) {
	const key = compactionKey(pane);
	const alerts = Object.entries(readWatchdogAlerts(store)).filter(
		([, { kind, identity }]) => kind !== 'context' || identity !== pane.key
	);
	store.writeMeta({ [key]: '', watchdog_alerts: JSON.stringify(Object.fromEntries(alerts)) });
}

/** An empty prompt with no tool or turn running, and nobody attached who might be typing. */
function idleClaudePane(pane: WatchdogPane, now: number): boolean {
	return !pane.attached && now - pane.activity >= quietFor && panes.idlePrompt(pane) === 'claude';
}

function readAttempts(
	store: TrackerPersistenceService,
	key: string,
	now: number
): TrackerCompactionAttempts | undefined {
	const value = store.getMeta(key);
	if (!value) return undefined;
	const attempts = JSON.parse(value) as TrackerCompactionAttempts;
	return now - attempts.at < attemptsExpire ? attempts : undefined;
}

function compactionKey({ key }: WatchdogPane) {
	return 'tracker_watchdog_compact:' + createHash('sha256').update(key).digest('hex');
}
