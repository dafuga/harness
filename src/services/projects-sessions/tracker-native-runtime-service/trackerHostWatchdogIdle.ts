// @harness-uid u_bl6xl2h4a3
import { watchdogIdleAttempts } from '../WatchdogIdleService';
import { paneNudgeKey, readPaneNudges } from './trackerHostWatchdogState';
import type { IdleDecision } from '../WatchdogIdleService.types';
import type { WatchdogPane, WatchdogScan } from '../WatchdogPaneService.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import { sessionHealthInterval } from './trackerSessionHealth';
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';

const nudge =
	'Continue the current task with the next concrete step. If work is blocked or done, record the state on the Tracker item and set it blocked or done. Flag only decisions Daniel needs to make.';

export async function applyIdleDecision(
	{
		store,
		driver,
		snapshot
	}: {
		store: TrackerPersistenceService;
		driver: TrackerWatchdogPort;
		snapshot: WatchdogScan;
	},
	{ decision, pane }: { decision: IdleDecision; pane: WatchdogPane },
	signal: AbortSignal
): Promise<void> {
	signal.throwIfAborted();
	const key = paneNudgeKey(pane);
	const run = snapshot.runs.find(({ id }) => id === decision.runId);
	const { at, count } = readPaneNudges(store, pane, run);
	if (at && snapshot.now - at <= sessionHealthInterval) return;
	const alert = { itemId: decision.id, kind: 'idle', identity: pane.key, session: pane.name };
	if (decision.action === 'alert' || count >= watchdogIdleAttempts) {
		const reason =
			decision.reason ??
			`Session ${pane.name} is still idle after ${watchdogIdleAttempts} watchdog continuation attempts.`;
		recordWatchdogAlert(store, { ...alert, reason }, snapshot.now);
		return;
	}
	// Reserve the attempt before writing so a restart or lost acknowledgement cannot repeat it.
	const attempt = count + 1;
	store.writeMeta({ [key]: `${snapshot.now}:${attempt}` });
	const { name, activity, createdAt, x, y } = pane;
	const sent = await driver
		.nudge(
			{
				id: key,
				itemId: decision.id,
				cli: decision.cli,
				message: nudge,
				requireWorking: true,
				pane: { key: pane.key, name, activity, createdAt, x, y }
			},
			signal
		)
		.catch(() => false);
	signal.throwIfAborted();
	store.appendLocal({
		itemId: decision.id,
		actor: 'Tracker',
		fields: {
			'note+': `watchdog nudge ${attempt}/${watchdogIdleAttempts} ${sent ? 'sent to' : 'could not verify submission in'} ${pane.name} on ${store.node}`
		}
	});
}
