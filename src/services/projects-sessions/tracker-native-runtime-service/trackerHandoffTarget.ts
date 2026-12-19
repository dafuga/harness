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
import { isCodexRateLimitExhausted } from './trackerCodexRateLimits';
import { isContextCheckpoint } from './trackerWatchdogContext';
import type { TrackerHandoffTarget } from './trackerWatchdogContext.types';

export const trackerContextLimit = 150_000;
export const trackerHardContextLimit = 170_000;
const trackerHardContextGrace = trackerHardContextLimit - trackerContextLimit;
const panes = new WatchdogPaneService();

/** Resolve the default policy, or one item's soft limit plus the same hard-stop grace. */
export function trackerContextLimits(limit: number | null = null): { soft: number; hard: number } {
	if (limit == null) return { soft: trackerContextLimit, hard: trackerHardContextLimit };
	return { soft: limit, hard: limit + trackerHardContextGrace };
}
/** The session over the context limit, or part way through a handoff, and the item it works on. */
export function handoffTarget(
	store: TrackerPersistenceService,
	scan: WatchdogScan,
	pane: WatchdogPane
): TrackerHandoffTarget | undefined {
	if (!pane.live || pane.name === 'cos') return undefined;
	const run = paneRun(scan, pane);
	const row = paneItem(scan, pane, run);
	if (!handoffEligible(row)) return undefined;
	const requested =
		checkpointStart(row, pane, run, scan.host) || Number(store.getMeta(handoffKey(pane)));
	const cli = run?.cli ?? paneProvider(pane);
	const { contextLimit } = row;
	const overLimit = (pane.contextTokens ?? 0) >= trackerContextLimits(contextLimit).soft;
	const reason = handoffReason(store, { cli, requested, overLimit, now: scan.now });
	if (!reason) return undefined;
	return { pane, id: row.id, requested, runId: run?.id, cli, reason, contextLimit };
}

function handoffReason(
	store: TrackerPersistenceService,
	{
		cli,
		requested,
		overLimit,
		now
	}: { cli?: TrackerHandoffTarget['cli']; requested: number; overLimit: boolean; now: number }
): TrackerHandoffTarget['reason'] | undefined {
	if (cli === 'codex' && isCodexRateLimitExhausted(store, now)) return 'codex-quota';
	if (overLimit || requested) return 'context';
	return undefined;
}

/** An absent reading is unknown: most scans do not sample the transcript. */
export function belowContextLimit(scan: WatchdogScan, pane: WatchdogPane) {
	if (pane.contextTokens === undefined) return false;
	const limit = paneItem(scan, pane, paneRun(scan, pane))?.contextLimit;
	return pane.contextTokens < trackerContextLimits(limit).soft;
}

function paneRun(scan: WatchdogScan, pane: WatchdogPane) {
	return scan.runs.find((candidate) => panes.matchesRun(pane, candidate));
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
		row?.status === 'in_progress' && !row.deleted && (!row.needsDaniel || row.resolved === true)
	);
}

export function handoffKey(pane: WatchdogPane) {
	return 'tracker_watchdog_context:' + createHash('sha256').update(pane.key).digest('hex');
}
