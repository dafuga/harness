// @harness-uid u_bl6xl2h4a3
import { createHash } from 'node:crypto';
import { WatchdogPaneService } from '../WatchdogPaneService';
import type {
	WatchdogItem,
	WatchdogPane,
	WatchdogRun,
	WatchdogScan
} from '../WatchdogPaneService.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { isContextCheckpoint } from './trackerWatchdogContext';
import type { TrackerHandoffTarget } from './trackerWatchdogContext.types';

export const trackerContextLimit = 80_000;
export const trackerHardContextLimit = 120_000;
const panes = new WatchdogPaneService();

/** The session over the context limit, or part way through a handoff, and the item it works on. */
export function handoffTarget(
	store: TrackerPersistenceService,
	scan: WatchdogScan,
	pane: WatchdogPane
): TrackerHandoffTarget | undefined {
	if (!pane.live) return undefined;
	const run = scan.runs.find((candidate) => panes.matchesRun(pane, candidate));
	const row = paneItem(scan, pane, run);
	if (!handoffEligible(row)) return undefined;
	const requested =
		checkpointStart(row, pane, run, scan.host) || Number(store.getMeta(handoffKey(pane)));
	if ((pane.contextTokens ?? 0) <= trackerContextLimit && !requested) return undefined;
	const cli = run?.cli ?? paneProvider(pane);
	return { pane, id: row.id, requested, runId: run?.id, cli };
}

/** An absent reading is unknown, not low: most scans do not sample the transcript. */
export function belowContextLimit({ contextTokens }: WatchdogPane) {
	return contextTokens !== undefined && contextTokens <= trackerContextLimit;
}

function paneProvider(pane: WatchdogPane) {
	if (pane.model?.startsWith('claude-')) return 'claude';
	if (pane.model?.startsWith('gemini-')) return 'gemini';
	return panes.idlePrompt(pane) ?? undefined;
}

function paneItem(scan: WatchdogScan, pane: WatchdogPane, run: WatchdogRun | undefined) {
	return run ? scan.items.find(({ id }) => id === run.itemId) : panes.manualItem(pane, scan.items);
}

function checkpointStart(
	row: WatchdogItem,
	pane: WatchdogPane,
	run: WatchdogRun | undefined,
	host: string
) {
	if (!run) return 0;
	const startedAt = Math.max(pane.createdAt, run.startedAt ?? 0, run.resumedAt ?? 0);
	return row.notes?.some(
		({ node, at, text }) => node === host && at >= startedAt && isContextCheckpoint(text)
	)
		? startedAt
		: 0;
}

function handoffEligible(row?: WatchdogItem): row is WatchdogItem {
	return (
		row?.status === 'in_progress' &&
		!row.deleted &&
		!row.deployGate &&
		(!row.needsDaniel || row.resolved === true)
	);
}

export function handoffKey(pane: WatchdogPane) {
	return 'tracker_watchdog_context:' + createHash('sha256').update(pane.key).digest('hex');
}
