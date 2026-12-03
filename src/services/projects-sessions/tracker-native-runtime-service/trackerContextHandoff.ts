// @harness-uid u_bl6xl2h4a3
import { trackerStoredSchedulingHold } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchItemFields';
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { WatchdogPaneService } from '../WatchdogPaneService';
import type { WatchdogPane, WatchdogScan } from '../WatchdogPaneService.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { handoffRunOwnership } from './trackerHostWatchdogState';
import { contextAlert } from './trackerHostWatchdogAlerts';
import { clearContextCompaction, compactClaudeContext } from './trackerContextCompaction';
import { hardStopContextHandoff, atHardContextLimit } from './trackerContextHardStop';
import { sessionHealthInterval } from './trackerSessionHealth';
import { isContextCheckpoint, trackerContextCheckpointPrefix } from './trackerWatchdogContext';
import { belowContextLimit, handoffKey, handoffTarget } from './trackerHandoffTarget';
import type { TrackerHandoffAttempt, TrackerHandoffTarget } from './trackerWatchdogContext.types';
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';

const panes = new WatchdogPaneService();

export const contextCloseKey = (session: string) => `tracker_context_close:${session}`;

export async function trackerContextHandoffs(
	store: TrackerPersistenceService,
	driver: TrackerWatchdogPort,
	scan: WatchdogScan & { canRelaunch?: boolean },
	signal: AbortSignal
): Promise<Set<string>> {
	const items = new TrackerItemReadRepository(store.database);
	const handled = new Set<string>();
	for (const pane of scan.panes) {
		if (belowContextLimit(scan, pane)) clearContextCompaction(store, pane);
		const target = handoffTarget(store, scan, pane);
		if (!target) continue;
		handled.add(pane.key);
		const host = { store, driver, items, now: scan.now, canRelaunch: scan.canRelaunch };
		if (target.cli === 'gemini' || atHardContextLimit(target))
			await hardStopContextHandoff(host, target, signal);
		else if (!target.requested && target.cli === 'claude' && target.contextLimit == null)
			await compactClaudeContext(host, target, signal);
		else await progressHandoff(host, target, signal);
	}
	return handled;
}

function handoffReady(item: TrackerItem, requested: number, node: string, now: number): boolean {
	return (
		item.status === 'in_progress' &&
		!item.deleted &&
		!trackerStoredSchedulingHold(item, now) &&
		item.notes_log.some(
			({ at, text, node: author }) =>
				author === node && Date.parse(at) >= requested && isContextCheckpoint(text)
		)
	);
}

async function progressHandoff(
	{
		store,
		driver,
		items,
		now,
		canRelaunch
	}: {
		store: TrackerPersistenceService;
		driver: TrackerWatchdogPort;
		items: TrackerItemReadRepository;
		now: number;
		canRelaunch?: boolean;
	},
	target: TrackerHandoffTarget,
	signal: AbortSignal
) {
	const { pane, id, requested } = target;
	const attempt =
		canRelaunch &&
		!trackerStoredSchedulingHold(items.getStored(id), now) &&
		handoffAttempt(store, target, now);
	const alert = (detail: string) => contextAlert(store, target, now, detail);
	if (!attempt || !driver.close) {
		alert('Chief of Staff can arrange a handoff when the pane is safe to pause.');
		return;
	}
	if (!requested) {
		const confirmed = await requestHandoff(
			store,
			driver,
			{ pane, id, cli: attempt.cli, now, reason: target.reason },
			signal
		);
		alert(handoffRequestedNote(confirmed, target.reason));
		return;
	}
	await finishHandoff({ store, driver, items, now }, { target, attempt }, signal);
}

function handoffRequestedNote(confirmed: boolean, reason?: TrackerHandoffTarget['reason']) {
	if (!confirmed) return 'Handoff prompt submission could not be verified.';
	return reason === 'codex-quota'
		? 'Codex quota reached 100%; requested checkpoint+stop handoff to preferred provider.'
		: 'Requested a handoff note.';
}

async function finishHandoff(
	{
		store,
		driver,
		items,
		now
	}: {
		store: TrackerPersistenceService;
		driver: TrackerWatchdogPort;
		items: TrackerItemReadRepository;
		now: number;
	},
	{ target, attempt }: { target: TrackerHandoffTarget; attempt: TrackerHandoffAttempt },
	signal: AbortSignal
) {
	const { id, pane, requested } = target;
	const ready = () => handoffReady(items.getStored(id), requested, store.node, now);
	const stillComplete = () => {
		const current = handoffRunOwnership(store, { id, runId: attempt.runId, pane });
		return Boolean(
			current && current.token === attempt.token && current.observed === attempt.observed && ready()
		);
	};
	if (!stillComplete()) {
		const overdue = now - requested >= 3 * sessionHealthInterval && !ready();
		contextAlert(
			store,
			target,
			now,
			overdue
				? 'The handoff note is overdue. Chief of Staff should inspect the idle pane.'
				: 'Waiting for the handoff note before relaunch.'
		);
		return;
	}
	if (await closeHandoff(store, driver, { pane, attempt, stillComplete }, signal))
		contextAlert(
			store,
			target,
			now,
			'Saved the handoff and closed the idle pane. Tracker will request a fresh session.'
		);
}

async function closeHandoff(
	store: TrackerPersistenceService,
	driver: TrackerWatchdogPort,
	{
		pane,
		attempt,
		stillComplete
	}: {
		pane: WatchdogPane;
		attempt: TrackerHandoffAttempt;
		stillComplete: () => boolean;
	},
	signal: AbortSignal
) {
	const key = attempt.token && contextCloseKey(attempt.token);
	const closed = await driver.close?.(
		{
			pane,
			cli: attempt.cli,
			attempt: attempt.token,
			observed: attempt.observed,
			stillComplete: () => {
				if (!stillComplete()) return false;
				// Persist the approved close before tmux can act, even if the hub stops mid-command.
				if (key) store.writeMeta({ [key]: String(attempt.runId) });
				return true;
			}
		},
		signal
	);
	if (!closed && key) store.writeMeta({ [key]: '' });
	return closed;
}

function handoffAttempt(
	store: TrackerPersistenceService,
	{ pane, id, runId, reason }: TrackerHandoffTarget,
	now: number
): TrackerHandoffAttempt | undefined {
	const wait = reason !== 'codex-quota' && now - pane.activity < sessionHealthInterval;
	if (!runId || pane.attached || wait) return undefined;
	const cli = panes.idlePrompt(pane);
	const ownership = handoffRunOwnership(store, { id, runId, pane });
	return cli && ownership ? { cli, runId, ...ownership } : undefined;
}

async function requestHandoff(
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
	const next = reason === 'codex-quota' ? 'on the preferred provider' : 'with the same model';
	const message = `${lead}Save a short checkpoint using tracker note ${id} with a note starting "${trackerContextCheckpointPrefix}". Include completed work, the exact worktree, branch and commit SHA, pending check IDs and next step. For an approved rollout, include its remaining targets, current provider authorization and the reference to the latest answer. Keep credentials and private answer text out of the checkpoint. Leave the item in progress and pause at the idle prompt. Tracker will continue the same item ${next} in a fresh session. Preserve the worktree.`;
	return driver.nudge({ pane, cli, message, id: key, itemId: id }, signal);
}
