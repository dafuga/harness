// @harness-uid u_gqry7pjhfl
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { trackerMapPriorityRank } from '../../../utils/projects-sessions/trackerPriorityRank';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { isCheckerItem } from './trackerAutoCheck';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import type { TrackerWatchedMap, TrackerWatchedPull } from './trackerPullWatchdog.types';

export const mapProgressAlertKind = 'map-progress-stalled';
const mapProgressStallMs = 120 * 60_000;
const mapProgressMetaKey = 'watchdog_map_progress';

type MapProgressRecord = Record<string, { percent: number; since: number; title?: string }>;

/** Derive map progress entries from locally tracked map and child task items. */
export function deriveLocalMaps(rows: readonly TrackerItem[]): TrackerWatchedMap[] {
	const maps: TrackerWatchedMap[] = [];
	for (const item of rows) {
		const map = toLocalMap(item, rows);
		if (map) maps.push(map);
	}
	return maps;
}

function toLocalMap(
	item: TrackerItem,
	rows: readonly TrackerItem[]
): TrackerWatchedMap | undefined {
	if (item.deleted || item.status === 'ignored') return undefined;
	if (item.kind !== 'map' && !/wayfinder\s*map/i.test(item.title ?? '')) return undefined;
	const match = /\b([a-z0-9_.-]+\/[a-z0-9_.-]+)\s*#\s*([1-9]\d*)/i.exec(item.title ?? '');
	if (!match) return undefined;
	const id = `${match[1].toLowerCase()}#${match[2]}`;
	const children = rows.filter((c) => isMapChild(c, item.id, id));
	if (!children.length) return undefined;
	const done = children.filter((c) => c.status === 'done').length;
	return {
		id,
		repo: match[1].toLowerCase(),
		number: Number(match[2]),
		title: item.title ?? id,
		percent: Math.round((done / children.length) * 100)
	};
}

function isMapChild(candidate: TrackerItem, mapItemId: string, mapId: string): boolean {
	return (
		!candidate.deleted &&
		candidate.id !== mapItemId &&
		candidate.status !== 'ignored' &&
		!isCheckerItem(candidate) &&
		(candidate.parent === mapItemId || trackerMapPriorityRank(candidate, [mapId]) === 0)
	);
}

/** Track each map's % and alert CoS if unchanged for 2+ hours while open PRs wait. */
export function watchMapProgress(
	store: TrackerPersistenceService,
	context: {
		maps: readonly TrackerWatchedMap[];
		pulls: readonly TrackerWatchedPull[];
		linkedByPr: ReadonlyMap<string, { pr: TrackerWatchedPull; item: TrackerItem }>;
		rows: readonly TrackerItem[];
	},
	at: number
): Set<string> {
	const raw = store.getMeta(mapProgressMetaKey) ?? '{}';
	const previous = JSON.parse(raw) as MapProgressRecord;
	const nextState: MapProgressRecord = {};
	const activeKeys = new Set<string>();
	for (const map of context.maps) {
		const waiting = mapWaitingPulls(map, context.pulls, context.linkedByPr);
		const prev = previous[map.id];
		const entry =
			prev?.percent === map.percent
				? { ...prev, title: map.title }
				: { percent: map.percent, since: at, title: map.title };
		nextState[map.id] = entry;
		if (!waiting.length || at - entry.since < mapProgressStallMs) continue;
		const key = `${map.id}:${mapProgressAlertKind}`;
		activeKeys.add(key);
		const localItem = context.rows.find(
			(r) => !r.deleted && new RegExp(`#${map.number}\\b`).test(r.title ?? '') && r.kind === 'map'
		);
		recordWatchdogAlert(
			store,
			{
				itemId: localItem?.id ?? map.id,
				key,
				kind: mapProgressAlertKind,
				identity: `${map.id}:${map.percent}:${entry.since}`,
				reason: `Map #${map.number} (${map.title}) progress unchanged at ${map.percent}% for 2+ hours while open PRs wait: ${waiting.map((p) => `#${p.number}`).join(', ')}.`,
				localOnly: !localItem
			},
			at
		);
	}
	const serialized = JSON.stringify(nextState);
	if (serialized !== raw) store.writeMeta({ [mapProgressMetaKey]: serialized });
	return activeKeys;
}

function mapWaitingPulls(
	map: TrackerWatchedMap,
	pulls: readonly TrackerWatchedPull[],
	linkedByPr: ReadonlyMap<string, { pr: TrackerWatchedPull; item: TrackerItem }>
) {
	const explicit = new Set(map.openPullNumbers ?? []);
	return pulls.filter((pr) => {
		if (pr.repo.toLowerCase() !== map.repo.toLowerCase()) return false;
		if (explicit.has(pr.number)) return true;
		if (
			new RegExp(`\\b(?:map|part\\s+of)\\b[^\\n]*#${map.number}\\b`, 'i').test(
				`${pr.title} ${pr.body ?? ''}`
			)
		)
			return true;
		const linked = linkedByPr.get(`${pr.repo.toLowerCase()}#${pr.number}`)?.item;
		return Boolean(linked && trackerMapPriorityRank(linked, [map.id]) === 0);
	});
}
