import { describe, expect, test } from 'vitest';
import {
	assembleFiveColumnBoard,
	buildBoardPageRequest,
	clampBoardLimit,
	formatLeftOutPrivateNotice,
	mergeBoardColumnPage,
	type LiveTaskCard
} from '../packages/hub/src/lib/preview/v13LiveBoardMapper';

const makeCard = (
	column: LiveTaskCard['column'],
	itemId: string,
	title: string,
	extra?: Partial<LiveTaskCard>
): LiveTaskCard => ({
	column,
	kind: 'task',
	row: { itemId, title },
	...extra
});

describe('v13LiveBoardMapper (3cab3a290b6 BOARD DATA)', () => {
	test('assembles all 5 columns from tasksBoard() with held, rest, unknownStatus, and leftOut.private notices', () => {
		const board = assembleFiveColumnBoard({
			columns: [
				{
					column: 'needs-you',
					offset: 0,
					total: 1,
					cards: [
						makeCard('needs-you', 't-ask', 'Approve release', {
							rest: 'parked',
							ask: {
								itemId: 't-ask', agentId: 'ag1', agentName: 'Builder', title: 'Approve release',
								question: 'Ship now?', options: [{ label: 'Yes', effect: 'Ships', recommended: true }, { label: 'No', effect: 'Holds' }],
								since: '2026-12-14T11:00:00.000Z'
							}
						})
					]
				},
				{
					column: 'blocked',
					offset: 0,
					total: 2,
					cards: [
						makeCard('blocked', 't-held', 'Held question task', { held: true }),
						makeCard('blocked', 't-b1', 'Waiting on CI')
					]
				},
				{ column: 'progress', offset: 0, total: 25, cards: [makeCard('progress', 't-p1', 'Building')] },
				{ column: 'todo', offset: 0, total: 1, cards: [makeCard('todo', 't-u1', 'Weird status', { rest: 'snoozed', unknownStatus: true })] },
				{ column: 'done', offset: 0, total: 1, cards: [makeCard('done', 't-d1', 'Finished')] }
			],
			leftOut: { ignored: 2, private: 3 },
			readAt: '2026-12-14T11:05:00.000Z'
		});

		expect(board.columns.map((c) => c.id)).toEqual(['needs-you', 'blocked', 'progress', 'todo', 'done']);
		expect(board.byId['needs-you'].cards[0].rest).toBe('parked');
		expect(board.byId['needs-you'].cards[0].ask?.question).toBe('Ship now?');
		expect(board.byId.blocked.cards[0].heldNotice).toBe('Chief of Staff is checking a question');
		expect(board.byId.blocked.cards[0].row.now).toBe('Chief of Staff is checking a question');
		expect(board.byId.todo.cards[0].unknownStatusNotice).toContain('To do');
		expect(board.byId.done.hasMore).toBe(false);
		expect(board.byId.progress.hasMore).toBe(true);
		expect(board.privateNotice).toBe('3 private items are not shown');
		expect(formatLeftOutPrivateNotice(1)).toBe('1 private item is not shown');
		expect(formatLeftOutPrivateNotice(0)).toBeNull();
	});

	test('clamps Show 20 more limit <= 50 and deduplicates merged pages by row.itemId', () => {
		expect(clampBoardLimit(20)).toBe(20);
		expect(clampBoardLimit(120)).toBe(50);
		expect(buildBoardPageRequest('needs-you', 20, 60)).toEqual({ column: 'needs-you', offset: 20, limit: 50 });

		const existing = {
			id: 'progress' as const,
			label: 'In progress',
			cards: [{ ...makeCard('progress', 't-1', 'One'), heldNotice: null, unknownStatusNotice: null }],
			total: 2,
			hasMore: true
		};
		const merged = mergeBoardColumnPage(existing, {
			column: 'progress',
			offset: 1,
			total: 2,
			cards: [makeCard('progress', 't-1', 'One'), makeCard('progress', 't-2', 'Two')]
		});
		expect(merged.cards.map((c) => c.row.itemId)).toEqual(['t-1', 't-2']);
		expect(merged.hasMore).toBe(false);
	});
});
