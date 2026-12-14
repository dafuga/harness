// Pure 5-column Tasks board assembler & pagination helpers for 3cab3a290b6 (BOARD DATA, LIVE READS v1).
// Columns always come from tasksBoard() itself: needs-you, blocked, progress, todo, done (no notStarted).
import type { HomeOpenAsk } from './v13LinkedReadsAdapter';

export type BoardColumnKey = 'needs-you' | 'blocked' | 'progress' | 'todo' | 'done';

export interface LiveTaskCard {
	column: BoardColumnKey;
	project?: string | null;
	row: { itemId: string; title: string; now?: string | null; runId?: string | null; [key: string]: unknown };
	priority?: string | null;
	due?: string | null;
	pr?: string | null;
	notes?: unknown[];
	kind: string;
	rest?: 'parked' | 'snoozed' | 'queued';
	ask?: HomeOpenAsk;
	held?: true;
	unknownStatus?: true;
}

export interface LiveBoardColumnSlice {
	column: BoardColumnKey;
	cards: LiveTaskCard[];
	offset: number;
	total: number;
}

export interface LiveTasksBoardPayload {
	columns: LiveBoardColumnSlice[];
	leftOut: { ignored: number; private: number };
	readAt: string;
	changedAt?: string;
	unreadable?: number;
}

export interface AssembledBoardColumn {
	id: BoardColumnKey;
	label: string;
	cards: Array<LiveTaskCard & { heldNotice: string | null; unknownStatusNotice: string | null }>;
	total: number;
	hasMore: boolean;
}

const COLUMN_ORDER: ReadonlyArray<readonly [BoardColumnKey, string]> = [
	['needs-you', 'Needs you'],
	['blocked', 'Blocked'],
	['progress', 'In progress'],
	['todo', 'To do'],
	['done', 'Done']
];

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

export function formatLeftOutPrivateNotice(privateCount: number): string | null {
	const n = Number.isFinite(privateCount) ? Math.max(0, Math.floor(privateCount)) : 0;
	if (n <= 0) return null;
	return n === 1 ? '1 private item is not shown' : `${n} private items are not shown`;
}

function decorateCard(card: LiveTaskCard): LiveTaskCard & { heldNotice: string | null; unknownStatusNotice: string | null } {
	const heldNotice = card.held ? 'Chief of Staff is checking a question' : null;
	const unknownStatusNotice = card.unknownStatus ? 'Status not recognized — placed in To do' : null;
	return {
		...card,
		row: card.held ? { ...card.row, now: heldNotice } : card.row,
		heldNotice,
		unknownStatusNotice
	};
}

function dedupeCards(cards: LiveTaskCard[]) {
	const seen = new Set<string>();
	const out: Array<LiveTaskCard & { heldNotice: string | null; unknownStatusNotice: string | null }> = [];
	for (const card of cards) {
		const id = String(card?.row?.itemId ?? '');
		if (!id || seen.has(id)) continue;
		seen.add(id);
		out.push(decorateCard(card));
	}
	return out;
}

export function assembleFiveColumnBoard(payload: LiveTasksBoardPayload) {
	const byCol = new Map(payload.columns.map((c) => [c.column, c]));
	const columns = COLUMN_ORDER.map(([id, label]): AssembledBoardColumn => {
		const slice = byCol.get(id);
		const cards = dedupeCards(slice?.cards ?? []);
		const total = Math.max(cards.length, slice?.total ?? cards.length);
		return {
			id,
			label,
			cards,
			total,
			// Done has no "older than 7 days" button until full history exists; only paginate within the 7-day total
			hasMore: cards.length < total
		};
	});
	return {
		columns,
		byId: Object.fromEntries(columns.map((c) => [c.id, c])) as Record<BoardColumnKey, AssembledBoardColumn>,
		leftOut: payload.leftOut,
		privateNotice: formatLeftOutPrivateNotice(payload.leftOut.private),
		readAt: payload.readAt,
		unreadable: payload.unreadable ?? 0
	};
}

export function mergeBoardColumnPage(
	existing: AssembledBoardColumn,
	nextSlice: LiveBoardColumnSlice
): AssembledBoardColumn {
	const seen = new Set(existing.cards.map((c) => String(c.row.itemId)));
	const added = dedupeCards(nextSlice.cards).filter((c) => !seen.has(String(c.row.itemId)));
	const cards = [...existing.cards, ...added];
	const total = Math.max(cards.length, nextSlice.total);
	return { ...existing, cards, total, hasMore: cards.length < total };
}
