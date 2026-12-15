import { expect, test, vi } from 'vitest';
import { mac, task } from '../support/linkedReadsMac';
import {
	parseWorkBoard,
	parseWorkDetail,
	parseTasksBoard,
	parseTaskDetail
} from '../../src/routes/api/hub-home/linkedReadPayload';
import { createTasksLive } from '../../src/lib/preview/tasks-live';

const itemId = 'workdraft1';
const draft = { recipient: 'Morgan', body: '  First paragraph\n\nSecond paragraph ✓  ' };
async function fixture() {
	const { ask } = mac([task(itemId)]);
	const board = await ask('homeTasksBoard');
	const card = board.columns.flatMap((part: { cards: unknown[] }) => part.cards)[0];
	Object.assign(card, { draftRecipient: draft.recipient, draft });
	const detail = await ask('homeTaskDetail', { itemId });
	detail.task.draft = { ...draft };
	return { board, detail };
}

test('MOCK Work list strips body, detail preserves it, Personal strips both', async () => {
	const { board, detail } = await fixture();
	expect(JSON.stringify(parseWorkBoard(board))).toContain('Morgan');
	expect(JSON.stringify(parseWorkBoard(board))).not.toContain('paragraph');
	expect(parseWorkDetail(detail)?.task?.draft).toEqual(draft);
	expect(JSON.stringify(parseTasksBoard(board))).not.toContain('Morgan');
	expect(JSON.stringify(parseTaskDetail(detail))).not.toContain('Morgan');
	detail.task.draft.body = 'x'.repeat(16001);
	expect(parseWorkDetail(detail)?.task?.draft).toBeUndefined();
});

test('MOCK Work detail is bound to the selected task and cleared on sign-out', async () => {
	const { board, detail } = await fixture();
	const ready = { state: 'ready' as const, answered: 1, linked: 1 };
	const send = vi.fn();
	const live = createTasksLive(
		{
			tasksBoard: async () => ({ ...ready, value: parseWorkBoard(board)! }),
			taskDetail: async () => ({ ...ready, value: parseWorkDetail(detail)! }),
			openAsks: vi.fn(),
			send
		},
		String
	);
	await live.refresh();
	expect(JSON.stringify(live.board)).toContain('Morgan');
	await live.detail(itemId);
	expect(live.current).toMatchObject({ draft });
	await live.detail('different1');
	expect(JSON.stringify(live.current)).not.toContain('Morgan');
	detail.task.card.held = true;
	await live.detail(itemId);
	expect(JSON.stringify(live.current)).not.toContain('Morgan');
	live.signOut();
	expect(live.current).toBeUndefined();
	expect(live.board).toBeUndefined();
	expect(send).not.toHaveBeenCalled();
});
