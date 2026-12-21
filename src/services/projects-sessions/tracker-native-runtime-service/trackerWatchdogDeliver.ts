// @harness-uid u_bl6xl2h4a3
import type { TrackerTmuxAdapter } from '../../../adapters/projects-sessions/TrackerTmuxAdapter';
import type { WatchdogPane } from '../WatchdogPaneService.types';
import { WatchdogPaneService } from '../WatchdogPaneService';
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';

const panes = new WatchdogPaneService();

/** Only one pane of exactly that name and owned by this run. */
export async function deliverToSession(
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
