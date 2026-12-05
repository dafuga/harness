// @harness-uid u_bl6xl2h4a3
import { dirname, join } from 'node:path';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { trackerStoredSchedulingHold } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchItemFields';
import { isTrackerAwaitingAnswer } from '../../../utils/projects-sessions/isTrackerAwaitingAnswer';
import { WatchdogPaneService } from '../WatchdogPaneService';
import { paneBackgroundWork } from '../watchdog-pane-service/paneBackgroundWork';
import type { WatchdogPane } from '../WatchdogPaneService.types';
import { withdrawContextAlerts } from './trackerContextCompaction';
import { markPaneCleared, readPaneResume, writePaneResume } from './trackerContextResumeState';
import { trackerContextLimits } from './trackerHandoffTarget';
import { contextAlert } from './trackerHostWatchdogAlerts';
import { handoffRunOwnership } from './trackerHostWatchdogState';
import { sessionHealthInterval } from './trackerSessionHealth';
import { isContextCheckpoint, trackerContextCheckpointPrefix } from './trackerWatchdogContext';
import type { TrackerHandoffTarget } from './trackerWatchdogContext.types';
import type { TrackerPaneResume, TrackerResumeHost } from './trackerContextResume.types';

const panes = new WatchdogPaneService();
const attemptLimit = 3;
const attemptGap = 60_000;
/** A pane that was printing a moment ago may still be writing its hand-off. */
const quietFor = 60_000;
const clearFailed =
	'Tracker could not clear the pane to resume its saved hand-off. Chief of Staff should check the session.';
const resumeFailed =
	'Tracker cleared the pane but could not type the resume prompt. Chief of Staff should resume the session.';

/** When this computer's session saved the hand-off note that is waiting to be resumed. */
export function handoffNoteAt(
	host: TrackerResumeHost,
	target: TrackerHandoffTarget
): number | undefined {
	const note = host.items
		.getStored(target.id)
		.notes_log.filter(
			({ at, text, node }) =>
				node === host.store.node && Date.parse(at) >= target.requested && isContextCheckpoint(text)
		)
		.at(-1);
	return note && Date.parse(note.at);
}

/** A saved hand-off in a quiet, unattended Claude pane that can be cleared now. */
export function readyToClear(host: TrackerResumeHost, target: TrackerHandoffTarget): boolean {
	return (
		resumesInPlace(target) &&
		handoffNoteAt(host, target) !== undefined &&
		quietClaudePane(target.pane, host.now)
	);
}

export function resumesInPlace(target: TrackerHandoffTarget): boolean {
	return Boolean(target.requested) && target.cli === 'claude' && target.reason === 'context';
}

/** Type `/clear` into the handed-off pane; a later scan types the resume prompt. */
export async function clearHandedOffPane(
	host: TrackerResumeHost,
	target: TrackerHandoffTarget,
	signal: AbortSignal
): Promise<void> {
	const saved = handoffNoteAt(host, target);
	if (saved === undefined) waitingForNote(host, target);
	else await clearSavedPane(host, { target, saved }, signal);
}

async function clearSavedPane(
	host: TrackerResumeHost,
	{ target, saved }: { target: TrackerHandoffTarget; saved: number },
	signal: AbortSignal
) {
	const { store, items, now } = host;
	const { pane, id } = target;
	if (trackerStoredSchedulingHold(items.getStored(id), now)) return;
	const state = nextClear(host, target, saved);
	if (!state) return;
	writePaneResume(store, pane, state);
	if (!(await type(host, { pane, id, message: '/clear' }, signal))) return;
	markPaneCleared(store, pane, { ...state, phase: 'resume', tries: 0 });
	withdrawContextAlerts(store, pane);
}

/** The next `/clear` to type now, alerting when a saved hand-off has waited too long for one. */
function nextClear(
	host: TrackerResumeHost,
	target: TrackerHandoffTarget,
	saved: number
): TrackerPaneResume | undefined {
	const { store, now } = host;
	const { pane, id, runId } = target;
	const { tries, at } = typedClears(store, pane, saved);
	const owned = runId && handoffRunOwnership(store, { id, runId, pane });
	if (!owned || tries >= attemptLimit || !quietClaudePane(pane, now)) {
		const stuck = tries >= attemptLimit || now - saved >= sessionHealthInterval;
		if (stuck) contextAlert(store, target, now, clearFailed);
		return undefined;
	}
	if (tries && now - at < attemptGap) return undefined;
	return { phase: 'clear', itemId: id, runId, tries: tries + 1, at: now };
}

/** Commands already typed for this hand-off note. */
function typedClears(store: TrackerResumeHost['store'], pane: WatchdogPane, saved: number) {
	const state = readPaneResume(store, pane);
	return state?.phase === 'clear' && state.at >= saved ? state : { tries: 0, at: 0 };
}

function waitingForNote({ store, now }: TrackerResumeHost, target: TrackerHandoffTarget) {
	const overdue = now - target.requested >= 3 * sessionHealthInterval;
	contextAlert(
		store,
		target,
		now,
		overdue
			? 'The handoff note is overdue. Chief of Staff should inspect the idle pane.'
			: 'Waiting for the handoff note before clearing the pane.'
	);
}

/** True while a cleared pane still waits for its resume prompt, so nothing else types into it. */
export async function resumeClearedPane(
	host: TrackerResumeHost,
	pane: WatchdogPane,
	signal: AbortSignal
): Promise<boolean> {
	const { store, items, now } = host;
	const state = readPaneResume(store, pane);
	if (state?.phase !== 'resume') return false;
	const item = items.getStored(state.itemId);
	if (!stillResumable(store, { pane, state, item })) {
		writePaneResume(store, pane);
		return false;
	}
	if (!trackerStoredSchedulingHold(item, now))
		await typeResume(host, { pane, state, limit: item.context_limit ?? null }, signal);
	return true;
}

function stillResumable(
	store: TrackerResumeHost['store'],
	{ pane, state, item }: { pane: WatchdogPane; state: TrackerPaneResume; item: TrackerItem }
) {
	const { itemId: id, runId } = state;
	const open = item.status === 'in_progress' && !item.deleted && !isTrackerAwaitingAnswer(item);
	return pane.live && open && Boolean(handoffRunOwnership(store, { id, runId, pane }));
}

async function typeResume(
	host: TrackerResumeHost,
	{ pane, state, limit }: { pane: WatchdogPane; state: TrackerPaneResume; limit: number | null },
	signal: AbortSignal
) {
	const { store, now } = host;
	const { itemId: id, tries, at } = state;
	if (tries >= attemptLimit || now - at >= 3 * sessionHealthInterval) {
		const target = { pane, id, requested: at, contextLimit: limit };
		contextAlert(store, target, now, resumeFailed);
		writePaneResume(store, pane);
		return;
	}
	if ((tries && now - at < attemptGap) || !emptyClaudePrompt(pane)) return;
	writePaneResume(store, pane, { ...state, tries: tries + 1, at: now });
	const message = resumePrompt(pane, id, limit);
	if (!(await type(host, { pane, id, message }, signal))) return;
	writePaneResume(store, pane);
	const done = `watchdog cleared and resumed session ${pane.name} on ${store.node} from its hand-off note`;
	store.appendLocal({ itemId: id, fields: { 'note+': done } });
}

function resumePrompt({ cwd }: WatchdogPane, id: string, limit: number | null) {
	const brief = cwd?.endsWith('/worktree')
		? `read your brief at ${join(dirname(cwd), 'brief.md')}, `
		: '';
	const { soft } = trackerContextLimits(limit);
	return `Tracker cleared this session after your context hand-off. Continue tracker item ${id}: ${brief}run tracker show ${id} and resume from the latest note starting "${trackerContextCheckpointPrefix}" and any newer notes. Use the worktree and branch it names, claim your paths again if needed, and keep working. Hand off the same way at ${soft.toLocaleString('en-US')} active context tokens.`;
}

function type(
	{ driver }: TrackerResumeHost,
	{ pane, id, message }: { pane: WatchdogPane; id: string; message: string },
	signal: AbortSignal
) {
	const { key, name, activity, createdAt, x, y } = pane;
	return driver.nudge(
		{
			id: `tracker_watchdog_resume:${id}:${activity}`,
			itemId: id,
			cli: 'claude',
			message,
			pane: { key, name, activity, createdAt, x, y }
		},
		signal
	);
}

/** An empty prompt with no turn running and nobody attached; background work gets longer. */
function quietClaudePane(pane: WatchdogPane, now: number): boolean {
	const quiet = paneBackgroundWork(pane) ? sessionHealthInterval : quietFor;
	return now - pane.activity >= quiet && emptyClaudePrompt(pane);
}

function emptyClaudePrompt(pane: WatchdogPane): boolean {
	return !pane.attached && panes.idlePrompt(pane) === 'claude';
}
