// Pure 5-column Tasks board assembler & pagination helpers for ce1b57d59dd (LIVE READS v1).
// Enforces Daniel's rule: Needs you beats other open columns by card.row.itemId, decrementing the other column's total.
import type { HomeOpenAsk, LinkedOpenAsks } from './v13LinkedReadsAdapter';

export type BoardColumnKey = 'todo' | 'progress' | 'blocked' | 'done';

export interface LiveBoardCard {
	column: BoardColumnKey;
	row: { itemId: string; title: string; [key: string]: unknown };
	[key: string]: unknown;
}

export interface LiveBoardColumnSlice {
	cards: LiveBoardCard[];
	total: number;
}

export interface LiveTasksBoardSnapshot {
	progress: LiveBoardColumnSlice;
	blocked: LiveBoardColumnSlice;
	done: LiveBoardColumnSlice;
	notStarted?: number;
	readAt: string;
	changedAt?: string;
	unreadable?: number;
}

export interface AssembledBoardColumn<TCard = LiveBoardCard> {
	id: 'needs-you' | BoardColumnKey;
	label: string;
	cards: TCard[];
	total: number;
	hasMore: boolean;
}

export function clampBoardLimit(limit = 20): number {
	if (!Number.isFinite(limit)) return 20;
	return Math.min(50, Math.max(1, Math.floor(limit)));
}

export function buildBoardPageRequest(column: BoardColumnKey, offset: number, limit = 20) {
	return {
		column,
		offset: Math.min(100_000, Math.max(0, Math.floor(offset))),
		limit: clampBoardLimit(limit)
	};
}

function dedupeColumn(
	id: BoardColumnKey,
	label: string,
	slice: LiveBoardColumnSlice | undefined,
	needsYouIds: ReadonlySet<string>
): AssembledBoardColumn<LiveBoardCard> {
	const rawCards = slice?.cards ?? [];
	const kept: LiveBoardCard[] = [];
	const seen = new Set<string>();
	let removedForNeedsYou = 0;
	for (const card of rawCards) {
		const itemId = String(card?.row?.itemId ?? '');
		if (!itemId || seen.has(itemId)) continue;
		seen.add(itemId);
		if (needsYouIds.has(itemId)) {
			removedForNeedsYou += 1;
			continue;
		}
		kept.push(card);
	}
	const adjustedTotal = Math.max(kept.length, (slice?.total ?? rawCards.length) - removedForNeedsYou);
	return { id, label, cards: kept, total: adjustedTotal, hasMore: kept.length < adjustedTotal };
}

export function assembleFiveColumnBoard(input: {
	initialBoard: LiveTasksBoardSnapshot;
	todoColumn?: LiveBoardColumnSlice;
	openAsks: LinkedOpenAsks;
}) {
	const needsYouCards: HomeOpenAsk[] = [];
	const needsYouIds = new Set<string>();
	for (const ask of input.openAsks.asks) {
		if (!ask.itemId || needsYouIds.has(ask.itemId)) continue;
		needsYouIds.add(ask.itemId);
		needsYouCards.push(ask);
	}
	const needsYou: AssembledBoardColumn<HomeOpenAsk> = {
		id: 'needs-you',
		label: 'Needs you',
		cards: needsYouCards,
		total: Math.max(needsYouCards.length, input.openAsks.total),
		hasMore: needsYouCards.length < input.openAsks.total
	};
	const blocked = dedupeColumn('blocked', 'Blocked', input.initialBoard.blocked, needsYouIds);
	const progress = dedupeColumn('progress', 'In progress', input.initialBoard.progress, needsYouIds);
	const todo = dedupeColumn('todo', 'To do', input.todoColumn, needsYouIds);
	const done = dedupeColumn('done', 'Done', input.initialBoard.done, needsYouIds);
	return {
		columns: { needsYou, blocked, progress, todo, done },
		readAt: input.initialBoard.readAt,
		unreadable: (input.initialBoard.unreadable ?? 0) + (input.openAsks.unreadable ?? 0)
	};
}

export function mergeBoardColumnPage(
	existing: AssembledBoardColumn<LiveBoardCard>,
	nextSlice: LiveBoardColumnSlice,
	needsYouIds: ReadonlySet<string>
): AssembledBoardColumn<LiveBoardCard> {
	const seen = new Set(existing.cards.map((c) => String(c.row.itemId)));
	const added: LiveBoardCard[] = [];
	let removed = 0;
	for (const card of nextSlice.cards) {
		const id = String(card?.row?.itemId ?? '');
		if (!id || seen.has(id)) continue;
		seen.add(id);
		if (needsYouIds.has(id)) {
			removed += 1;
			continue;
		}
		added.push(card);
	}
	const cards = [...existing.cards, ...added];
	const total = Math.max(cards.length, nextSlice.total - removed);
	return { ...existing, cards, total, hasMore: cards.length < total };
}
