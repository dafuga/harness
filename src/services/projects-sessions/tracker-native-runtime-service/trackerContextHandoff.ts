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
import {
	clearHandedOffPane,
	readyToClear,
	resumeClearedPane,
	resumesInPlace
} from './trackerContextResume';
import { sessionHealthInterval } from './trackerSessionHealth';
import { isContextCheckpoint } from './trackerWatchdogContext';
import { handoffRequestedNote, requestHandoff } from './trackerContextRequest';
import { belowContextLimit, handoffTarget } from './trackerHandoffTarget';
import type {
	TrackerHandoffAttempt,
	TrackerHandoffTarget,
	TrackerHardStopHost
} from './trackerWatchdogContext.types';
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
		const host = { store, driver, items, now: scan.now, canRelaunch: scan.canRelaunch };
		if (await resumeClearedPane(host, pane, signal)) {
			handled.add(pane.key);
			continue;
		}
		const target = handoffTarget(store, scan, pane);
		if (!target) continue;
		handled.add(pane.key);
		await handOff(host, target, signal);
	}
	return handled;
}

/** A saved Claude hand-off is cleared in place; other sessions close for a fresh one. */
async function handOff(
	host: TrackerHardStopHost,
	target: TrackerHandoffTarget,
	signal: AbortSignal
) {
	const { requested, cli, contextLimit } = target;
	if (cli === 'gemini' || (atHardContextLimit(target) && !readyToClear(host, target)))
		await hardStopContextHandoff(host, target, signal);
	else if (!requested && cli === 'claude' && contextLimit == null)
		await compactClaudeContext(host, target, signal);
	else if (resumesInPlace(target)) await clearHandedOffPane(host, target, signal);
	else await progressHandoff(host, target, signal);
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
