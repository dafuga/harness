import { describe, expect, test } from 'vitest';
import {
	assembleFiveColumnBoard,
	buildBoardPageRequest,
	clampBoardLimit,
	mergeBoardColumnPage,
	type LiveBoardCard
} from '../packages/hub/src/lib/preview/v13LiveBoardMapper';

const card = (column: LiveBoardCard['column'], itemId: string, title: string): LiveBoardCard => ({
	column,
	row: { itemId, title }
});

describe('v13LiveBoardMapper (ce1b57d59dd 5-column board + pagination)', () => {
	test('deduplicates openAsks by card.row.itemId, decrements other column total, and includes To do column', () => {
		const board = assembleFiveColumnBoard({
			initialBoard: {
				progress: { cards: [card('progress', 't-1', 'Active task'), card('progress', 't-ask', 'Waiting on Daniel')], total: 25 },
				blocked: { cards: [card('blocked', 't-b1', 'Blocked task')], total: 10 },
				done: { cards: [card('done', 't-d1', 'Done task')], total: 5 },
				notStarted: 12,
				readAt: '2026-12-14T10:55:00.000Z'
			},
			todoColumn: { cards: [card('todo', 't-todo1', 'Not started task')], total: 12 },
			openAsks: {
				asks: [{
					itemId: 't-ask', agentId: 'ag1', agentName: 'Builder', title: 'Waiting on Daniel',
					question: 'Approve?', options: [{ label: 'Yes', effect: 'Continues', recommended: true }, { label: 'No', effect: 'Stops' }],
					since: '2026-12-14T10:50:00.000Z'
				}],
				total: 1,
				unreadable: 0,
				readAt: '2026-12-14T10:55:00.000Z'
			}
		});

		expect(board.columns.needsYou.cards.map((a) => a.itemId)).toEqual(['t-ask']);
		expect(board.columns.needsYou.total).toBe(1);
		expect(board.columns.progress.cards.map((c) => c.row.itemId)).toEqual(['t-1']);
		expect(board.columns.progress.total).toBe(24);
		expect(board.columns.progress.hasMore).toBe(true);
		expect(board.columns.todo.label).toBe('To do');
		expect(board.columns.todo.cards.map((c) => c.row.itemId)).toEqual(['t-todo1']);
		expect(board.columns.todo.total).toBe(12);
		expect(board.columns.blocked.total).toBe(10);
		expect(board.columns.done.total).toBe(5);
	});

	test('clamps Show 20 more pagination limit to <= 50 and merges column pages without duplicates', () => {
		expect(clampBoardLimit(20)).toBe(20);
		expect(clampBoardLimit(200)).toBe(50);
		expect(clampBoardLimit(0)).toBe(1);
		expect(buildBoardPageRequest('todo', 20, 80)).toEqual({ column: 'todo', offset: 20, limit: 50 });

		const merged = mergeBoardColumnPage(
			{ id: 'todo', label: 'To do', cards: [card('todo', 't-1', 'First')], total: 3, hasMore: true },
			{ cards: [card('todo', 't-1', 'First'), card('todo', 't-2', 'Second'), card('todo', 't-ask', 'Ask')], total: 3 },
			new Set(['t-ask'])
		);
		expect(merged.cards.map((c) => c.row.itemId)).toEqual(['t-1', 't-2']);
		expect(merged.total).toBe(2);
		expect(merged.hasMore).toBe(false);
	});
});
