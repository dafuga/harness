// @harness-uid u_gda6t3ccnm
import { trackerClockMilliseconds } from './nextTrackerClock';

export const defaultTrackerMapPriority: readonly string[] = [
	'dafuga/harness#899',
	'dafuga/harness#973'
];

export interface TrackerRankableItem {
	id: string;
	priority?: string | null;
	title?: string | null;
	notes?: string | null;
	adapter_instructions?: string | null;
	parent?: string | null;
	project?: string | null;
	agent?: string | null;
	repo?: string | null;
	kind?: string | null;
	clocks?: string | null;
	created_at?: string | null;
	due?: string | null;
}

export interface TrackerRankOptions {
	mapPriority?: readonly string[];
	resolveParent?: (id: string) => TrackerRankableItem | undefined;
}

interface ParsedMapEntry {
	raw: string;
	repo?: string;
	number?: string;
}

const mapRefPattern =
	/(?:([a-z0-9_.-]+\/[a-z0-9_.-]+)\s*#\s*([1-9]\d*)|github\.com\/([a-z0-9_.-]+\/[a-z0-9_.-]+)\/issues\/([1-9]\d*)|\b(?:part\s+of|map|workstream)\b[^\n.;]*?#([1-9]\d*))/gi;
const entryPattern = /^(?:([a-z0-9_.-]+\/[a-z0-9_.-]+)\s*)?#([1-9]\d*)$|^([1-9]\d*)$/i;

/** @pure Map item priority strings (`urgent > high > normal > low`) to ascending sort ranks. */
export function trackerPriorityRank(priority?: string | null): number {
	switch (priority) {
		case 'urgent':
			return 0;
		case 'high':
			return 1;
		case 'low':
			return 3;
		default:
			return 2;
	}
}

/** @pure Rank an item by configured map priority (Harness #899/#973 first), other maps, then non-map work. */
export function trackerMapPriorityRank(
	item: TrackerRankableItem,
	mapPriority: readonly string[] = defaultTrackerMapPriority,
	resolveParent?: (id: string) => TrackerRankableItem | undefined
): number {
	const refs = collectMapRefs(item, resolveParent);
	for (let i = 0; i < mapPriority.length; i++) {
		const entry = parseMapEntry(mapPriority[i]);
		if (matchesMapEntry(item, refs, entry, resolveParent)) return i;
	}
	return refs.hasAnyMap ? mapPriority.length : mapPriority.length + 1;
}

/** @pure Return the oldest request/creation timestamp in ms so older launches rank first. */
export function trackerItemAgeMs(
	item: Pick<TrackerRankableItem, 'clocks' | 'created_at' | 'due'>
): number {
	const clocks = parseClocks(item.clocks);
	const clock = clocks.auto ?? clocks.due;
	if (clock) {
		const ms = trackerClockMilliseconds(clock);
		if (ms > 0) return ms;
	}
	const created = item.created_at ? Date.parse(item.created_at) : NaN;
	if (Number.isFinite(created)) return created;
	const due = item.due ? Date.parse(item.due) : NaN;
	return Number.isFinite(due) ? due : Number.MAX_SAFE_INTEGER;
}

/** @pure Order launch candidates by item priority, map priority, then age (oldest first). */
export function compareTrackerLaunchCandidates(
	a: TrackerRankableItem,
	b: TrackerRankableItem,
	options: TrackerRankOptions = {}
): number {
	const list = options.mapPriority ?? defaultTrackerMapPriority;
	const byPriority = trackerPriorityRank(a.priority) - trackerPriorityRank(b.priority);
	if (byPriority !== 0) return byPriority;
	const byMap =
		trackerMapPriorityRank(a, list, options.resolveParent) -
		trackerMapPriorityRank(b, list, options.resolveParent);
	if (byMap !== 0) return byMap;
	const byAge = trackerItemAgeMs(a) - trackerItemAgeMs(b);
	return byAge !== 0 ? byAge : a.id.localeCompare(b.id);
}

function parseClocks(raw?: string | null): Record<string, string | undefined> {
	if (!raw) return {};
	try {
		return JSON.parse(raw) as Record<string, string | undefined>;
	} catch {
		return {};
	}
}

function parseMapEntry(entry: string): ParsedMapEntry {
	const trimmed = entry.trim().toLowerCase();
	const match = entryPattern.exec(trimmed);
	if (!match) return { raw: trimmed };
	const number = match[2] ?? match[3];
	const repo = match[1]?.toLowerCase();
	return { raw: trimmed, repo, number };
}

function collectMapRefs(
	item: TrackerRankableItem,
	resolveParent?: (id: string) => TrackerRankableItem | undefined
) {
	const parent = item.parent ? resolveParent?.(item.parent) : undefined;
	const scoped = new Set<string>();
	const bare = new Set<string>();
	for (const text of itemTexts(item, parent)) extractRefsFromText(text, scoped, bare);
	if (item.kind === 'map') extractOwnNumber(item.title, bare);
	extractOwnNumber(parent?.title, bare);
	return {
		scoped,
		bare,
		parentId: item.parent?.toLowerCase(),
		hasAnyMap: Boolean(item.parent) || scoped.size > 0 || bare.size > 0
	};
}

function itemTexts(item: TrackerRankableItem, parent?: TrackerRankableItem): string[] {
	return [item.title, item.notes, item.adapter_instructions, parent?.title, parent?.notes].filter(
		(value): value is string => Boolean(value)
	);
}

function extractRefsFromText(text: string, scoped: Set<string>, bare: Set<string>) {
	mapRefPattern.lastIndex = 0;
	for (let match = mapRefPattern.exec(text); match; match = mapRefPattern.exec(text)) {
		const repo = (match[1] ?? match[3])?.toLowerCase();
		const num = match[2] ?? match[4] ?? match[5];
		if (!num) continue;
		if (repo) scoped.add(`${repo}#${num}`);
		else bare.add(num);
	}
}

function extractOwnNumber(title: string | null | undefined, bare: Set<string>) {
	const match = title ? /#([1-9]\d*)\b/.exec(title) : null;
	if (match) bare.add(match[1]);
}

function matchesMapEntry(
	item: TrackerRankableItem,
	refs: ReturnType<typeof collectMapRefs>,
	entry: ParsedMapEntry,
	resolveParent?: (id: string) => TrackerRankableItem | undefined
): boolean {
	if (refs.parentId && refs.parentId === entry.raw) return true;
	if (!entry.number) {
		const haystack = `${item.title ?? ''}\n${item.notes ?? ''}`.toLowerCase();
		return haystack.includes(entry.raw);
	}
	if (entry.repo && refs.scoped.has(`${entry.repo}#${entry.number}`)) return true;
	if (!refs.bare.has(entry.number)) return false;
	if (!entry.repo) return true;
	return itemMatchesRepo(item, entry.repo, resolveParent);
}

function itemMatchesRepo(
	item: TrackerRankableItem,
	targetRepo: string,
	resolveParent?: (id: string) => TrackerRankableItem | undefined
): boolean {
	const repoSlug =
		inferItemRepo(item) ?? (item.parent ? inferItemRepo(resolveParent?.(item.parent)) : undefined);
	if (!repoSlug) return true;
	if (repoSlug.includes('/')) return repoSlug === targetRepo;
	const [, name] = targetRepo.split('/');
	return repoSlug === name;
}

function inferItemRepo(item?: TrackerRankableItem): string | undefined {
	if (!item) return undefined;
	const text = [item.repo, item.title, item.notes].filter(Boolean).join(' ');
	const matched =
		/github\.com\/([a-z0-9_.-]+\/[a-z0-9_.-]+)/i.exec(text) ??
		/\b([a-z0-9_.-]+\/[a-z0-9_.-]+)\s*#/i.exec(item.title ?? '');
	if (matched) return matched[1].toLowerCase();
	const trimmed = (item.project ?? item.agent)?.trim().toLowerCase();
	return trimmed && trimmed.length > 0 ? trimmed : undefined;
}
