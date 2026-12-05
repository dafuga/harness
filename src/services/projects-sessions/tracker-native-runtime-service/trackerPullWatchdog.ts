// @harness-uid u_6pplddl5ap
import type { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { TrackerHostEffects } from './nativeTrackerHostEffects.types';
import {
	ensureAutoCheckerItem,
	extractItemPrUrls,
	findExistingChecker,
	isCheckerItem
} from './trackerAutoCheck';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from './trackerHostWatchdogState';
import { mapProgressAlertKind, watchMapProgress } from './trackerMapWatchdog';
import { defaultGithubPullWatch, readOpenPulls, readWatchedMaps } from './trackerPullWatchGithub';
import type {
	TrackerPullWatchSource,
	TrackerWatchedMap,
	TrackerWatchedPull
} from './trackerPullWatchdog.types';

export { mapProgressAlertKind };
export type { TrackerPullWatchSource, TrackerWatchedMap, TrackerWatchedPull };
export const stalePrAlertKind = 'stale-pr';

const minute = 60_000;
const stalePrCheckerMs = 30 * minute;
const stalePrAlertMs = 60 * minute;

/** Monitor stale PRs (30m auto-checker, 60m CoS alert) and stalled maps (2h unchanged % with open PRs). */
export function createPullWatchdog(
	store: TrackerPersistenceService,
	{
		source,
		hostEffects,
		modelStatusFile,
		now
	}: {
		source?: TrackerPullWatchSource;
		hostEffects?: Pick<TrackerHostEffects, 'launch' | 'adapter'>;
		modelStatusFile?: string;
		now: () => number;
	}
) {
	const reader = source ?? defaultGithubPullWatch(hostEffects);
	const intervalMs = source?.pollIntervalMs ?? 5 * minute;
	let lastPoll = -Infinity;

	return async (items: TrackerItemReadRepository, signal: AbortSignal): Promise<boolean> => {
		const at = now();
		if (at - lastPoll < intervalMs) return false;
		lastPoll = at;
		const rows = items.list({ status: 'all', limit: -1 });
		const pulls = await readOpenPulls(reader, rows, isOpenTask, signal);
		const maps = await readWatchedMaps(reader, rows, signal);
		const linkedByPr = matchPullsToOpenItems(pulls, rows);
		const activeStale = watchStalePulls(store, items, linkedByPr, { at, modelStatusFile });
		const activeMaps = watchMapProgress(store, { maps, pulls, linkedByPr, rows }, at);
		const changedStale = retainAlertsOfKind(store, stalePrAlertKind, activeStale);
		const changedMaps = retainAlertsOfKind(store, mapProgressAlertKind, activeMaps);
		return changedStale || changedMaps || activeStale.size > 0 || activeMaps.size > 0;
	};
}

function isOpenTask(item: TrackerItem): boolean {
	return (
		!item.deleted &&
		item.status !== 'done' &&
		item.status !== 'ignored' &&
		(item.kind ?? 'task') === 'task' &&
		!isCheckerItem(item)
	);
}

function matchPullsToOpenItems(pulls: readonly TrackerWatchedPull[], rows: readonly TrackerItem[]) {
	const openItems = rows.filter(isOpenTask);
	const matched = new Map<string, { pr: TrackerWatchedPull; item: TrackerItem }>();
	for (const pr of pulls) {
		const item = findLinkedItem(pr, openItems);
		if (item) matched.set(`${pr.repo.toLowerCase()}#${pr.number}`, { pr, item });
	}
	return matched;
}

function findLinkedItem(pr: TrackerWatchedPull, openItems: readonly TrackerItem[]) {
	const prUrlLower = pr.url.toLowerCase();
	const byUrl = openItems.find((item) =>
		extractItemPrUrls(item).some((u) => u.toLowerCase() === prUrlLower)
	);
	if (byUrl) return byUrl;
	const prText = `${pr.headRefName ?? ''} ${pr.title} ${pr.body ?? ''}`;
	const byId = openItems.find((item) =>
		new RegExp(`(?:^|[^a-z0-9])${item.id.slice(0, 6)}(?:[a-z0-9]{4})?(?:$|[^a-z0-9])`, 'i').test(
			prText
		)
	);
	if (byId) return byId;
	return openItems.find((item) => {
		const m = new RegExp(`${pr.repo}\\s*#\\s*([1-9]\\d*)`, 'i').exec(item.title ?? '');
		return Boolean(m && new RegExp(`#${m[1]}\\b`).test(`${pr.title} ${pr.body ?? ''}`));
	});
}

function watchStalePulls(
	store: TrackerPersistenceService,
	items: TrackerItemReadRepository,
	linkedByPr: ReadonlyMap<string, { pr: TrackerWatchedPull; item: TrackerItem }>,
	{ at, modelStatusFile }: { at: number; modelStatusFile?: string }
): Set<string> {
	const activeKeys = new Set<string>();
	for (const [prKey, entry] of linkedByPr) {
		const alertKey = checkStalePull({ store, items, at, modelStatusFile }, prKey, entry);
		if (alertKey) activeKeys.add(alertKey);
	}
	return activeKeys;
}

function pullLastActivity(
	store: TrackerPersistenceService,
	pr: TrackerWatchedPull,
	item: TrackerItem
): { prUpdatedAt: number; lastActivity: number } {
	const prUpdatedAt = Date.parse(pr.updatedAt) || 0;
	const itemAt = Date.parse(item.updated_at ?? '') || 0;
	const runAt = maxRunActivity(store, item.id, false);
	return { prUpdatedAt, lastActivity: Math.max(prUpdatedAt, runAt) || itemAt };
}

function checkerHasActivity(
	store: TrackerPersistenceService,
	existing: { id: string; status: string },
	prUpdatedAt: number
): boolean {
	if (existing.status === 'done') return true;
	const checkerAt = maxRunActivity(store, existing.id, true);
	return checkerAt > 0 && checkerAt >= prUpdatedAt;
}

function checkStalePull(
	ctx: {
		store: TrackerPersistenceService;
		items: TrackerItemReadRepository;
		at: number;
		modelStatusFile?: string;
	},
	prKey: string,
	{ pr, item }: { pr: TrackerWatchedPull; item: TrackerItem }
): string | undefined {
	const { prUpdatedAt, lastActivity } = pullLastActivity(ctx.store, pr, item);
	if (!lastActivity || ctx.at - lastActivity < stalePrCheckerMs) return undefined;
	const existing = findExistingChecker(ctx.store, item.id, [pr.url], prUpdatedAt || undefined);
	if (!existing) {
		ensureAutoCheckerItem(ctx.store, ctx.items, item.id, {
			now: ctx.at,
			reason: `Stale PR ${prKey} with no checker and no activity for 30+ min`,
			prUrls: [pr.url],
			modelStatusFile: ctx.modelStatusFile,
			sinceMs: prUpdatedAt || undefined
		});
		return undefined;
	}
	if (ctx.at - lastActivity < stalePrAlertMs) return undefined;
	if (checkerHasActivity(ctx.store, existing, prUpdatedAt)) return undefined;
	const key = `${stalePrAlertKind}:${prKey}`;
	const reason = `PR ${prKey} (${pr.url}) linked to ${item.id} has had no check activity for 60+ min.`;
	recordWatchdogAlert(
		ctx.store,
		{ itemId: item.id, key, kind: stalePrAlertKind, identity: `${prKey}:${pr.updatedAt}`, reason },
		ctx.at
	);
	return key;
}

function maxRunActivity(
	store: TrackerPersistenceService,
	itemId: string,
	startedOnly: boolean
): number {
	const cols = startedOnly
		? 'activity_at, resumed_at, started_at, ended_at, 0'
		: 'activity_at, resumed_at, started_at, ended_at, queued_at, 0';
	const filter = startedOnly ? ' AND started_at IS NOT NULL' : '';
	const row = store.database
		.prepare(`SELECT max(coalesce(${cols})) AS at FROM runs WHERE item_id = ?${filter}`)
		.get(itemId) as { at: number | null } | undefined;
	return row?.at ?? 0;
}

function retainAlertsOfKind(
	store: TrackerPersistenceService,
	kind: string,
	active: ReadonlySet<string>
) {
	const previous = readWatchdogAlerts(store);
	const kept = Object.entries(previous).filter(
		([k, alert]) => alert.kind !== kind || active.has(k)
	);
	if (kept.length === Object.keys(previous).length) return false;
	store.writeMeta({ watchdog_alerts: JSON.stringify(Object.fromEntries(kept)) });
	return true;
}
