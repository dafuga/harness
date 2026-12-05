// @harness-uid u_bl6xl2h4a3
import type { WatchdogPane } from '../WatchdogPaneService.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { handoffKey } from './trackerHandoffTarget';
import { trackerContextCheckpointPrefix } from './trackerWatchdogContext';
import type { TrackerHandoffTarget } from './trackerWatchdogContext.types';
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';

/** Ask an over-limit session to save the note its hand-off resumes from. */
export async function requestHandoff(
	store: TrackerPersistenceService,
	driver: TrackerWatchdogPort,
	input: {
		pane: WatchdogPane;
		id: string;
		cli: 'codex' | 'claude';
		now: number;
		reason?: TrackerHandoffTarget['reason'];
	},
	signal: AbortSignal
): Promise<boolean> {
	const { pane, id, cli, now, reason } = input;
	const key = handoffKey(pane);
	store.writeMeta({ [key]: String(now) });
	const lead = reason === 'codex-quota' ? 'Codex quota reached 100% — do not spend credits. ' : '';
	const message = `${lead}Save a short checkpoint using tracker note ${id} with a note starting "${trackerContextCheckpointPrefix}". Include completed work, the exact worktree and branch, pending checks and the next step. Leave the item in progress and pause at the idle prompt. ${nextStep(cli, reason)} Preserve the worktree.`;
	return driver.nudge({ pane, cli, message, id: key, itemId: id }, signal);
}

export function handoffRequestedNote(confirmed: boolean, reason?: TrackerHandoffTarget['reason']) {
	if (!confirmed) return 'Handoff prompt submission could not be verified.';
	return reason === 'codex-quota'
		? 'Codex quota reached 100%; requested checkpoint+stop handoff to preferred provider.'
		: 'Requested a handoff note.';
}

function nextStep(cli: 'codex' | 'claude', reason?: TrackerHandoffTarget['reason']) {
	if (cli === 'claude') return 'Tracker will then clear this pane and continue the same item here.';
	const next = reason === 'codex-quota' ? 'on the preferred provider' : 'with the same model';
	return `Tracker will continue the same item ${next} in a fresh session.`;
}
