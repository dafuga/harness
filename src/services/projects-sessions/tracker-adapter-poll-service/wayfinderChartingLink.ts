import type { TrackerAdapterSource } from '../../../repositories/projects-sessions/TrackerAdapterRepository.types';
import type { TrackerAdapterIntakeContext } from '../TrackerAdapterPollService.types';
import { recordWatchdogAlert } from '../tracker-native-runtime-service/trackerHostWatchdogAlerts';
import type { TrackerWayfinderMap } from './readWayfinderIntake.types';

const CHARTED_BY_LINE = /\bCharted\s+by\s+tracker\s+`?([a-z0-9]{4,32})`?/i;
const NOTICE_META_KEY = 'wayfinder_charting_notices';

interface ChartingItemRow {
	id: string;
	map: string | null;
	status: string;
}

export function extractChartedByTrackerId(body: string | null | undefined): string | undefined {
	if (!body) return undefined;
	const notes = notesSection(body);
	const match = CHARTED_BY_LINE.exec(notes) ?? CHARTED_BY_LINE.exec(body);
	return match?.[1]?.toLowerCase();
}

function notesSection(body: string): string {
	const start = /^#{2,3}\s+Notes\s*$/im.exec(body);
	if (!start) return '';
	const rest = body.slice(start.index + start[0].length);
	return rest.split(/^#{1,3}\s/m)[0] ?? '';
}

function findChartingItem(
	context: TrackerAdapterIntakeContext,
	rawId: string
): ChartingItemRow | undefined {
	const exact = context.store.database
		.prepare('SELECT id, map, status FROM items WHERE id = ? AND deleted = 0')
		.get(rawId) as ChartingItemRow | undefined;
	if (exact) return exact;
	const matches = context.store.database
		.prepare('SELECT id, map, status FROM items WHERE id LIKE ? AND deleted = 0 LIMIT 2')
		.all(`${rawId}%`) as ChartingItemRow[];
	return matches.length === 1 ? matches[0] : undefined;
}

function readNotices(context: TrackerAdapterIntakeContext): Record<string, string> {
	const row = context.store.database
		.prepare('SELECT v FROM meta WHERE k = ?')
		.get(NOTICE_META_KEY) as { v?: string } | undefined;
	if (!row?.v) return {};
	try {
		return JSON.parse(row.v) as Record<string, string>;
	} catch {
		return {};
	}
}

function markNoticeOnce(
	context: TrackerAdapterIntakeContext,
	noticeKey: string,
	at: string
): boolean {
	const notices = readNotices(context);
	if (Object.hasOwn(notices, noticeKey)) return false;
	notices[noticeKey] = at;
	context.store.writeMeta({ [NOTICE_META_KEY]: JSON.stringify(notices) });
	return true;
}

/**
 * Link a Wayfinder map to its "Charted by tracker <id>" item (without overwriting an existing
 * different map link) and return that item's ID so created ticket items get parent = map task.
 */
export function resolveWayfinderChartingParent(
	context: TrackerAdapterIntakeContext,
	source: TrackerAdapterSource,
	map: TrackerWayfinderMap,
	dryRun: boolean
): string | undefined {
	const rawId = extractChartedByTrackerId(map.body);
	if (!rawId) return undefined;
	const item = findChartingItem(context, rawId);
	const now = (context.dependencies.now ?? Date.now)();
	const at = new Date(now).toISOString();
	if (!item) {
		if (!dryRun && markNoticeOnce(context, `missing:${map.html_url}:${rawId}`, at)) {
			recordWatchdogAlert(
				context.store,
				{
					itemId: source.id,
					kind: 'wayfinder-charting-missing',
					identity: `${map.html_url}:${rawId}`,
					reason: `Wayfinder map ${map.html_url} names unknown charting tracker item ${rawId}.`
				},
				now
			);
		}
		return undefined;
	}
	if (!dryRun) {
		syncChartingItemMap(context, source, { item, map, at });
	}
	return item.id;
}

function syncChartingItemMap(
	context: TrackerAdapterIntakeContext,
	source: TrackerAdapterSource,
	input: { item: ChartingItemRow; map: TrackerWayfinderMap; at: string }
): void {
	const { item, map, at } = input;
	if (!item.map) {
		context.store.appendLocal({
			itemId: item.id,
			fields: { map: map.html_url },
			actor: source.id
		});
		return;
	}
	if (item.map.toLowerCase() === map.html_url.toLowerCase()) return;
	if (!markNoticeOnce(context, `conflict:${item.id}:${map.html_url}`, at)) return;
	context.store.appendLocal({
		itemId: item.id,
		fields: {
			'note+': `Wayfinder map ${map.html_url} references this item, but map is already linked to ${item.map} (not overwritten).`
		},
		actor: source.id
	});
}
