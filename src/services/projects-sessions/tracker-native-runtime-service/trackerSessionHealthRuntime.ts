// @harness-uid u_bl6xl2h4a3
import { randomUUID } from 'node:crypto';
import type {
	TrackerDispatcherService,
	TrackerDispatchResult
} from '../../agents-providers/TrackerDispatcherService';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { trackerClockMilliseconds } from '../../../utils/projects-sessions/nextTrackerClock';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { WatchdogPane } from '../WatchdogPaneService.types';
import { trackerSessionItemPrefix } from '../tracker-local-api-service/trackerLocalItemMutation';
import { runSessionName } from './trackerFinishedSessions';
import { readTrackerSlotState } from './trackerSlotInvariants';
import { trackerProviderHold } from './trackerProviderHolds';
import { blockMissingItem, recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from './trackerHostWatchdogState';
import { trackerSessionHealth } from './trackerSessionHealth';
import { trackerSessionBoundItems } from './trackerManualLiveness';
import { flagRecoveryError, recoverTrackerSession } from './trackerSessionRecovery';
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';
import type {
	TrackerSessionHealthIssue,
	TrackerSessionHealthReadInput,
	TrackerWatchdogLaunch
} from './trackerSessionHealth.types';
import { trackerWatchdogWindows } from './trackerWatchdogPort';

const healthKinds = new Set(['missing', 'launch-stuck', 'orphan', 'finished']);

export function readTrackerSessionHealth(
	store: TrackerPersistenceService,
	items: readonly TrackerItem[],
	snapshot: TrackerSessionHealthReadInput
) {
	const runs = new TrackerRunReadRepository(store.database, store.node);
	const clocks = store.database.prepare('SELECT clocks FROM items WHERE id = ?');
	const links = store.database.prepare('SELECT v FROM meta WHERE k GLOB ?');
	return trackerSessionHealth({
		...snapshot,
		sessionBoundItems: trackerSessionBoundItems(store.database),
		judgedByRun: runJudgedPanes(store, snapshot.panes, snapshot.now),
		host: store.node,
		reportUnassigned: store.node === 'daniel-primary-mbp',
		items,
		runs: (id) => runs.list({ itemId: id }),
		scheduleAt(id) {
			const row = clocks.get(id) as { clocks: string } | undefined;
			const { auto, status } = JSON.parse(row?.clocks ?? '{}') as Record<string, string>;
			return Math.max(trackerClockMilliseconds(auto ?? ''), trackerClockMilliseconds(status ?? ''));
		},
		linkedItems: (runId) =>
			(links.all(`${trackerSessionItemPrefix}${runId}:*`) as { v: string }[]).map(({ v }) => v)
	});
}

/**
 * A launcher pane of a finished run gets the run's grace and keep-alive exceptions, and a pane
 * already reported by a run rule is not reported again for its item.
 */
function runJudgedPanes(
	store: TrackerPersistenceService,
	panes: readonly WatchdogPane[],
	now: number
): ReadonlySet<string> {
	const { report, violations } = readTrackerSlotState(store, panes, { now, cap: null });
	const judged = new Set([
		...report.leftover.map(({ session }) => session).filter((name) => runSessionName.test(name)),
		...violations.map(({ session }) => session)
	]);
	return new Set(panes.filter(({ name }) => judged.has(name)).map(({ key }) => key));
}

export async function applyTrackerSessionHealth(
	store: TrackerPersistenceService,
	issues: readonly TrackerSessionHealthIssue[],
	state: { now: number; items: readonly TrackerItem[]; launch?: TrackerWatchdogLaunch },
	signal: AbortSignal
) {
	// The hub delivers request-only alerts through the one-minute launch scan.
	const monitored = issues.filter(
		({ kind, identity }) => kind !== 'launch-stuck' || !identity.startsWith('request:')
	);
	const active = new Set(monitored.filter(({ kind }) => kind !== 'missing').map(healthKey));
	const stored = readWatchdogAlerts(store);
	const existing = Object.entries(stored);
	const retained = existing.filter(
		([key, alert]) => !healthKinds.has(alert.kind) || active.has(key)
	);
	if (retained.length !== existing.length)
		store.writeMeta({ watchdog_alerts: JSON.stringify(Object.fromEntries(retained)) });
	for (const issue of monitored) {
		signal.throwIfAborted();
		await publishIssue(store, issue, state);
	}
}

async function publishIssue(
	store: TrackerPersistenceService,
	issue: TrackerSessionHealthIssue,
	{
		now,
		items,
		launch
	}: { now: number; items: readonly TrackerItem[]; launch?: TrackerWatchdogLaunch }
) {
	const candidate = items.find(({ id, deleted }) => id === issue.item_id && !deleted);
	const item =
		candidate && new TrackerItemReadRepository(store.database, () => now).getStored(candidate.id);
	if (resolveRecoveryHold(store, { item, candidate, launch }, issue, now)) return;
	if (issue.kind !== 'missing') {
		recordWatchdogAlert(
			store,
			{
				...issue,
				itemId: issue.item_id,
				key: healthKey(issue),
				localOnly: !item || issue.kind === 'finished'
			},
			now
		);
		return;
	}
	if (!item) return;
	const progress =
		issue.recover && launch
			? await recoverTrackerSession(store, { item, launch, now })
			: issue.reason;
	if (progress) noteRecoveryProgress(store, issue, progress);
}

function resolveRecoveryHold(
	store: TrackerPersistenceService,
	{
		item,
		candidate,
		launch
	}: { item?: TrackerItem; candidate?: TrackerItem; launch?: TrackerWatchdogLaunch },
	issue: TrackerSessionHealthIssue,
	now: number
) {
	if (!item) return false;
	if (issue.blockReason) {
		blockMissingItem(store, { item, candidate, reason: issue.blockReason });
		if (issue.unbound) recordUnboundStartAlert(store, item, issue, now);
		return true;
	}
	if (!launch || item.launch_source !== 'recovery' || issue.kind !== 'launch-stuck') return false;
	if (recoveryProviderHold(store, item.id, now)) return false;
	flagRecoveryError(store, item, now, issue.reason);
	return true;
}

/**
 * An item started without a run, brief, or session binding cannot be relaunched, so say so to
 * Chief of Staff once, with the fix, instead of leaving only the blocked note behind.
 */
function recordUnboundStartAlert(
	store: TrackerPersistenceService,
	item: TrackerItem,
	issue: TrackerSessionHealthIssue,
	now: number
) {
	const reason =
		`Tracker recovery: item ${item.id} is in progress without a managed run, a launch brief, or a recorded manual session, so it cannot be relaunched. Owner: Chief of Staff. ` +
		`Add a brief with \`tracker note ${item.id} "<resume brief>"\` or bind the working session, then unblock and start it again.`;
	recordWatchdogAlert(
		store,
		{ itemId: item.id, kind: 'unbound-start', reason, identity: issue.identity },
		now
	);
}

/** A relaunch waiting for its provider is held, not stuck. */
function recoveryProviderHold(store: TrackerPersistenceService, itemId: string, now: number) {
	const latest = new TrackerRunReadRepository(store.database, store.node)
		.list({ itemId })
		.filter(({ node }) => node === store.node)
		.at(-1);
	return latest ? trackerProviderHold(store, latest.cli, now) : null;
}

function noteRecoveryProgress(
	store: TrackerPersistenceService,
	issue: TrackerSessionHealthIssue,
	progress: string
) {
	const key = `watchdog_missing_progress:${issue.item_id}`;
	const identity = `${issue.identity}:${progress}`;
	if (store.getMeta(key) === identity) return;
	store.appendLocal(
		{
			itemId: issue.item_id,
			actor: 'Tracker',
			fields: { 'note+': `watchdog recovery: ${progress}` }
		},
		() => store.writeMeta({ [key]: identity })
	);
}

function healthKey(issue: TrackerSessionHealthIssue): string {
	if (issue.kind === 'orphan' || issue.kind === 'finished')
		return `${issue.item_id}:${issue.kind}:${issue.session}`;
	return `${issue.item_id}:${issue.kind}`;
}

export function trackerRecoveryLaunch(
	dispatch?: TrackerDispatcherService
): TrackerWatchdogLaunch | undefined {
	if (!dispatch) return undefined;
	return (item, attempt) =>
		dispatch.request(item.id, {
			source: 'recovery',
			token: attempt?.token ?? randomUUID(),
			expectedAuto: item.auto,
			rung: attempt?.rung
		});
}

export async function recheckTrackerRecovery(
	{
		store,
		driver,
		signal
	}: { store: TrackerPersistenceService; driver: TrackerWatchdogPort; signal: AbortSignal },
	item: TrackerItem,
	launch: TrackerWatchdogLaunch,
	now: number
): Promise<TrackerDispatchResult> {
	const repository = new TrackerItemReadRepository(store.database, () => now);
	const panes = await (driver.inventory?.(signal) ?? driver.scan(signal));
	signal.throwIfAborted();
	if (!panes) return { status: 'ignored', reason: 'tmux inventory unavailable' } as const;
	const windows = await trackerWatchdogWindows(driver, signal);
	const current = repository.getStored(item.id);
	const issue = readTrackerSessionHealth(store, [current], { panes, now, windows }).find(
		({ item_id }) => item_id === item.id
	);
	if (current.auto !== item.auto || issue?.kind !== 'missing' || !issue.recover)
		return { status: 'held', reason: 'item or session state changed during recovery' } as const;
	return launch(current);
}
