// @harness-uid u_hl52projbc
import { addDays, formatDayHeading, inScope, lisbonParts, todayIso } from './hubCalendarModel';
import type { HubCalendarEntry } from './hubCalendarModel.types';
import type {
	HubList,
	HubListDue,
	HubListDueChip,
	HubListProgress,
	HubListReminderPreset,
	HubListsSummary,
	HubListTextSegment
} from './hubLists.types';
import type { HubScope } from './hubScope.types';

export const HUB_LISTS_PATH = '/api/hub-lists';

const URL_PATTERN = /https?:\/\/[^\s<>"'`]+/gi;

export function computeListProgress(list: Pick<HubList, 'items'>): HubListProgress {
	const total = list.items.length;
	const done = list.items.filter((item) => item.done).length;
	const remaining = total - done;
	const allDone = total > 0 && remaining === 0;
	const percent = total === 0 ? 0 : Math.round((done / total) * 100);
	let label = `${done} of ${total} done`;
	let shortLabel = `${done} of ${total}`;
	if (total === 0) {
		label = 'No items yet';
		shortLabel = '0 items';
	} else if (allDone) {
		label = `All ${total} done`;
		shortLabel = 'All done';
	}
	return { done, total, remaining, percent, allDone, label, shortLabel };
}

function displayBucket(list: HubList): number {
	if (computeListProgress(list).allDone) return 2;
	return list.showOnHome ? 0 : 1;
}

export function sortListsForDisplay(lists: readonly HubList[]): HubList[] {
	return lists
		.filter((list) => !list.deletedAt)
		.sort((left, right) => {
			const bucketDiff = displayBucket(left) - displayBucket(right);
			if (bucketDiff !== 0) return bucketDiff;
			if (displayBucket(left) === 0 && left.homeOrder !== right.homeOrder) {
				return left.homeOrder - right.homeOrder;
			}
			const updatedDiff = Date.parse(right.updatedAt) - Date.parse(left.updatedAt);
			return updatedDiff !== 0 ? updatedDiff : left.id.localeCompare(right.id);
		});
}

export function summarizeListsForScope(
	lists: readonly HubList[],
	scope: HubScope
): HubListsSummary {
	const active = lists.filter((list) => !list.deletedAt && inScope(list.area, scope));
	const totalLists = active.length;
	const onHomeCount = active.filter((list) => list.showOnHome).length;
	const itemsLeft = active.reduce((sum, list) => sum + computeListProgress(list).remaining, 0);
	const listWord = totalLists === 1 ? 'list' : 'lists';
	const itemWord = itemsLeft === 1 ? 'item' : 'items';
	return {
		totalLists,
		onHomeCount,
		itemsLeft,
		label: `${totalLists} ${listWord} · ${onHomeCount} on Home · ${itemsLeft} ${itemWord} left`
	};
}

function visibleOnHomeForDay(list: HubList, today: string): boolean {
	if (list.deletedAt || !list.showOnHome) return false;
	if (!computeListProgress(list).allDone) return true;
	const doneIso = list.allDoneAt ?? list.updatedAt;
	return today <= todayIso(Date.parse(doneIso));
}

export function selectHomeLists(
	lists: readonly HubList[],
	scope: HubScope,
	nowMs: number
): HubList[] {
	const today = todayIso(nowMs);
	return lists
		.filter((list) => inScope(list.area, scope) && visibleOnHomeForDay(list, today))
		.sort((left, right) =>
			left.homeOrder !== right.homeOrder
				? left.homeOrder - right.homeOrder
				: Date.parse(right.updatedAt) - Date.parse(left.updatedAt)
		);
}

export function selectListsForAgent(lists: readonly HubList[], agentId: string): HubList[] {
	return lists.filter((list) => !list.deletedAt && list.allowedAgentIds.includes(agentId));
}

export function effectiveDueAt(due: HubListDue): string {
	return due.snoozedUntil ?? due.dueAt;
}

export function projectListsToCalendarEntries(
	lists: readonly HubList[],
	_nowMs?: number
): HubCalendarEntry[] {
	const entries: HubCalendarEntry[] = [];
	for (const list of lists) {
		if (list.deletedAt || !list.due) continue;
		const { remaining } = computeListProgress(list);
		if (remaining <= 0) continue;
		entries.push({
			id: `list-due-${list.id}`,
			title: `${list.name} · ${remaining} left`,
			kind: 'reminder',
			area: list.area,
			at: effectiveDueAt(list.due),
			context: 'List'
		});
	}
	return entries.sort((left, right) => Date.parse(left.at) - Date.parse(right.at));
}

export function countDueLists(lists: readonly HubList[], nowMs: number): number {
	return lists.filter(
		(list) =>
			!list.deletedAt &&
			list.due !== null &&
			computeListProgress(list).remaining > 0 &&
			Date.parse(effectiveDueAt(list.due)) <= nowMs
	).length;
}

export function formatListDueChip(list: HubList, nowMs: number): HubListDueChip | null {
	const { allDone, remaining } = computeListProgress(list);
	if (allDone) return { label: 'All done', tone: 'ok' };
	if (!list.due) return null;
	const effectiveMs = Date.parse(effectiveDueAt(list.due));
	if (effectiveMs <= nowMs && remaining > 0) return { label: 'Due now', tone: 'now' };
	const parts = lisbonParts(effectiveMs);
	if (parts.iso === todayIso(nowMs)) return { label: `Today ${parts.time}`, tone: 'today' };
	return { label: formatDayHeading(parts.iso), tone: 'neutral' };
}

function lisbonWallToIso(isoDate: string, hour: number, minute: number): string {
	const [year, month, day] = isoDate.split('-').map(Number);
	const guess = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
	const parts = lisbonParts(guess);
	const [pYear, pMonth, pDay] = parts.iso.split('-').map(Number);
	const [pHour, pMinute] = parts.time.split(':').map(Number);
	const offset = Date.UTC(pYear, pMonth - 1, pDay, pHour, pMinute) - guess;
	return new Date(guess - offset).toISOString();
}

export function computeReminderAt(dueAtIso: string, preset: HubListReminderPreset): string | null {
	if (preset === 'none') return null;
	const dueMs = Date.parse(dueAtIso);
	if (Number.isNaN(dueMs)) return null;
	if (preset === 'at-due') return new Date(dueMs).toISOString();
	return lisbonWallToIso(addDays(lisbonParts(dueMs).iso, -1), 18, 0);
}

export function parsePastedItemLines(rawText: string): string[] {
	return rawText
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => line.length > 0);
}

function trimUrlTrailing(rawUrl: string): string {
	let url = rawUrl;
	while (url.length > 0 && /[.,;:!?)]$/.test(url)) {
		if (url.endsWith(')')) {
			const opens = url.split('(').length;
			const closes = url.split(')').length;
			if (opens === closes) break;
		}
		url = url.slice(0, -1);
	}
	return url;
}

export function tokenizeItemText(text: string): HubListTextSegment[] {
	if (!text) return [];
	const segments: HubListTextSegment[] = [];
	let cursor = 0;
	URL_PATTERN.lastIndex = 0;
	for (const match of text.matchAll(URL_PATTERN)) {
		const start = match.index ?? 0;
		const url = trimUrlTrailing(match[0]);
		if (start > cursor) segments.push({ kind: 'text', text: text.slice(cursor, start) });
		segments.push({ kind: 'link', text: url, href: url });
		cursor = start + url.length;
	}
	if (cursor < text.length) segments.push({ kind: 'text', text: text.slice(cursor) });
	return segments;
}

export function countNewAgentItems(list: Pick<HubList, 'items'>): number {
	return list.items.filter((item) => item.isNewForOwner === true).length;
}
