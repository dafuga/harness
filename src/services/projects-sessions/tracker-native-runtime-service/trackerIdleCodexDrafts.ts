// @harness-uid u_bl6xl2h4a3
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { WatchdogPaneService } from '../WatchdogPaneService';
import type {
	WatchdogItem,
	WatchdogPane,
	WatchdogRun,
	WatchdogScan
} from '../WatchdogPaneService.types';
import { addressedDraftInFlight } from './trackerPaneDeliveryAttempt';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from './trackerHostWatchdogState';
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';

const panes = new WatchdogPaneService();
const grace = 15_000;
const kind = 'idle-composer-draft';
const attemptsKey = 'watchdog_idle_draft_attempts';

/** Runs on the same serial tick as answer and Hub delivery, after the foreground retry window. */
export async function watchIdleCodexDrafts(
	store: TrackerPersistenceService,
	driver: TrackerWatchdogPort,
	snapshot: WatchdogScan,
	signal: AbortSignal
): Promise<void> {
	const drafts = snapshot.panes.filter((pane) => panes.hasIdleCodexDraft(pane));
	const retained = new Set(
		snapshot.panes.filter(({ live, screen }) => live && screen === null).map(({ key }) => key)
	);
	for (const { key } of drafts) retained.add(key);
	const recorded = JSON.parse(store.getMeta(attemptsKey) ?? '[]') as string[];
	const attempts = new Set(recorded.filter((key) => retained.has(key)));
	if (attempts.size !== recorded.length) saveAttempts(store, attempts);
	const recover = reserveDraftRecovery(store, driver, attempts, signal);
	for (const pane of drafts) {
		if (await recoverOrAlertDraft(store, snapshot, pane, recover)) retained.delete(pane.key);
	}
	clearDraftAlerts(store, retained);
}

async function recoverOrAlertDraft(
	store: TrackerPersistenceService,
	snapshot: WatchdogScan,
	pane: WatchdogPane,
	recover: (pane: WatchdogPane, run: WatchdogRun) => Promise<boolean>
): Promise<boolean> {
	if (snapshot.now - pane.activity < grace) return false;
	const run = snapshot.runs.find((candidate) => panes.matchesRun(pane, candidate));
	const item = run
		? snapshot.items.find(({ id }) => id === run.itemId)
		: panes.manualItem(pane, snapshot.items);
	if (!item || item.deleted || item.status === 'done' || item.status === 'ignored') return false;
	if (
		mayRecoverDraft(pane, item, run, snapshot.host) &&
		!addressedDraftInFlight(store, pane.name, snapshot.now) &&
		(await recover(pane, run))
	)
		return true;
	recordDraftAlert(store, pane, item.id, snapshot.now);
	return false;
}

function mayRecoverDraft(
	pane: WatchdogPane,
	item: WatchdogItem,
	run: WatchdogRun | undefined,
	host: string
): run is WatchdogRun {
	return Boolean(
		run?.cli === 'codex' &&
		!pane.attached &&
		!item.needsDaniel &&
		!panes.isStopped(pane, item.notes ?? [], host, 'codex')
	);
}

function reserveDraftRecovery(
	store: TrackerPersistenceService,
	driver: TrackerWatchdogPort,
	attempts: Set<string>,
	signal: AbortSignal
) {
	const runs = new TrackerRunReadRepository(store.database, store.node);
	return async (pane: WatchdogPane, run: WatchdogRun) => {
		if (!driver.recoverIdleDraft || attempts.has(pane.key)) return false;
		if (
			!runs
				.list({ itemId: run.itemId })
				.some(({ id, node }) => id === run.id && node === store.node)
		)
			return false;
		attempts.add(pane.key);
		saveAttempts(store, attempts);
		const submitted = await driver.recoverIdleDraft(pane, signal).catch(() => false);
		signal.throwIfAborted();
		return submitted;
	};
}

function saveAttempts(store: TrackerPersistenceService, attempts: Set<string>) {
	store.writeMeta({ [attemptsKey]: JSON.stringify([...attempts]) });
}

function recordDraftAlert(
	store: TrackerPersistenceService,
	pane: WatchdogPane,
	itemId: string,
	at: number
) {
	recordWatchdogAlert(
		store,
		{
			itemId,
			kind,
			session: pane.name,
			identity: pane.key,
			reason: `Session ${pane.name} is idle with an unsubmitted Codex composer draft. Chief of Staff, check the session.`
		},
		at
	);
}

function clearDraftAlerts(store: TrackerPersistenceService, active: Set<string>) {
	const entries = Object.entries(readWatchdogAlerts(store));
	const retained = entries.filter(([, alert]) => alert.kind !== kind || active.has(alert.identity));
	if (retained.length < entries.length)
		store.writeMeta({ watchdog_alerts: JSON.stringify(Object.fromEntries(retained)) });
}
