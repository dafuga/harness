import type { Board, Row } from '../support/linkedReadsMac.types';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { readTrackerSources } from '../../../reports/src/lib/projects-sessions/project-overview/projectOverviewTracker';
import * as payload from '../../src/routes/api/hub-home/linkedReadPayload';
import { now, recent, tomorrow, task, question, mac, detail } from '../support/linkedReadsMac';

beforeEach(() => void vi.useFakeTimers({ now, toFake: ['Date'] }));
afterEach(() => void vi.useRealTimers());

const cardsOf = (board: Board | null) => board?.columns.flatMap(({ cards }) => cards) ?? [];
const totalOf = (board: Board | null) =>
	board?.columns.reduce((sum, { total }) => sum + total, 0) ?? 0;

test('every open item of any status, kind, owner, agent and flag has one card; totals add up', async () => {
	const flags: Row[] = [
		{},
		question,
		{ needs_daniel: true, resolved: false, question: 'No choices' },
		{ needs_daniel: true, resolved: true, answer: 'Yes', question: 'Answered?' },
		{ review_status: 'awaiting Chief of Staff review' },
		{ parked_until: tomorrow },
		{ remind_at: tomorrow },
		{ auto: 'token' },
		{ every: '1d', recurring: true }
	];
	const statuses = ['open', 'in_progress', 'blocked', 'done', 'a-new-status'];
	const people = [
		{ owner: 'cos', agent: 'cos' },
		{ owner: 'Daniel' },
		{ owner: null, agent: null }
	];
	const kinds = ['task', 'plan', 'reminder', 'a-new-kind'];
	const rows = statuses.flatMap((status) =>
		flags.flatMap((flag) =>
			people.flatMap((who) => kinds.map((kind) => ({ ...who, kind, ...flag, status })))
		)
	);
	const items = rows.map((row, index) => task(`every${index}`, row));
	const out = [
		task('gone', { status: 'ignored' }),
		task('secret', { sensitive: true }),
		task('family', { agent: 'family' })
	];
	const { ask } = mac([...items, ...out, task('removed', { deleted: true })]);
	const sent = await ask('homeTasksBoard');
	expect(Object.keys(sent).sort()).toEqual(['changedAt', 'columns', 'readAt', 'status', 'version']);
	const board = payload.parseTasksBoard(sent);
	expect(board?.unreadable).toBe(0);
	expect(totalOf(board)).toBe(items.length);
	const seen: string[] = [];
	for (const { column, total } of board?.columns ?? [])
		for (let offset = 0; offset < total; offset += 50) {
			const page = await ask('homeTasksBoard', { column, offset, limit: 50 });
			seen.push(...cardsOf(payload.parseTasksBoard(page)).map(({ row }) => row.itemId));
		}
	expect(seen.sort()).toEqual(items.map(({ id }) => id as string).sort());
	// 12 of each status and flag; a held question puts its 36 unblocked items in Blocked too.
	expect(board?.columns.map(({ column, total }) => [column, total])).toEqual([
		['needs-you', 48],
		['blocked', 96 + 36],
		['progress', 84],
		['todo', 168],
		['done', 108]
	]);
});

test.each([
	['done beats an open question', { ...question, status: 'done' }, 'done', {}],
	['a question beats in progress', { ...question, status: 'in_progress' }, 'needs-you', {}],
	['also for Chief of Staff', { ...question, owner: 'cos', agent: 'cos' }, 'needs-you', {}],
	['an answer alone', { ...question, resolved: true, answer: 'Yes' }, 'blocked', {}],
	['a note that says done', { notes_log: [{ at: recent, text: 'All done.' }] }, 'todo', {}],
	['parked', { parked_until: tomorrow }, 'todo', { rest: 'parked' }],
	['snoozed', { remind_at: tomorrow }, 'todo', { rest: 'snoozed' }],
	['a snoozed question', { ...question, remind_at: tomorrow }, 'needs-you', { rest: 'snoozed' }],
	['waiting for a session', { auto: 'token' }, 'todo', { rest: 'queued' }],
	['started without a session', { status: 'in_progress' }, 'progress', {}],
	['an unknown status', { status: 'a-new-status' }, 'todo', { unknownStatus: true }]
])('%s: the card is in the right column', async (_, change, column, more) => {
	const { ask } = mac([task('seen', change as Row)]);
	const cards = cardsOf(payload.parseTasksBoard(await ask('homeTasksBoard')));
	expect(cards).toMatchObject([{ column, ...(more as Row) }]);
	expect(cards[0]?.ask?.question).toBe(column === 'needs-you' ? question.question : undefined);
	const opened = payload.parseTaskDetail(await ask('homeTaskDetail', detail));
	expect(opened?.task?.card).toEqual(cards[0]);
});

test('a question Chief of Staff holds back is said on a blocked card, never its text', async () => {
	const held = { review_status: 'awaiting Chief of Staff review', question: 'Hidden words?' };
	const { ask } = mac([task('seen', { ...held, blocked_reason: 'Hidden reason' })]);
	const board = await ask('homeTasksBoard');
	const now = 'Chief of Staff is checking a question';
	expect(cardsOf(payload.parseTasksBoard(board))).toMatchObject([
		{ column: 'blocked', held: true, row: { now } }
	]);
	expect(JSON.stringify(board)).not.toContain('Hidden');
});

test('a running session puts a task in progress, and a finished run does not finish it', async () => {
	const { ask, fetcher } = mac([], true);
	const sources = await readTrackerSources(fetcher, true);
	const board = payload.parseTasksBoard(await ask('homeTasksBoard'));
	const recorded = cardsOf(board);
	expect(recorded.length).toBeGreaterThan(0);
	for (const { column, row } of recorded) {
		const item = sources.items.find(({ id }) => id === row.itemId);
		expect(column === 'done').toBe(item?.status === 'done');
		if (item?.status === 'in_progress') expect(['progress', 'needs-you']).toContain(column);
	}
});

test('more of one column follows on from the first cards, without gaps or repeats', async () => {
	const done = Array.from({ length: 65 }, (_, index) =>
		task(`done${index}`, { status: 'done', updated_at: new Date(now - index * 1000).toISOString() })
	);
	const { ask, asked } = mac([...done, task('waiting')]);
	const first = payload.parseTasksBoard(await ask('homeTasksBoard'));
	const start = first?.columns.find(({ column }) => column === 'done');
	const page = { column: 'done', offset: 20, limit: 50 };
	const more = payload.parseTasksBoard(await ask('homeTasksBoard', page));
	expect(more?.columns).toMatchObject([{ column: 'done', offset: 20, total: 65 }]);
	const ids = [start, more?.columns[0]].flatMap((part) =>
		part?.cards.map((card) => card.row.itemId)
	);
	expect(ids).toEqual(done.map(({ id }) => id));
	const selections = asked
		.filter((path) => path.startsWith('/home-details?'))
		.map((path) => new URLSearchParams(path.split('?')[1]).get('ids')?.split(','));
	expect(selections).toEqual([cardsOf(first).map((card) => card.row.itemId), ids.slice(20)]);
	const todo = await ask('homeTasksBoard', { column: 'todo', offset: 0, limit: 20 });
	expect(todo).toMatchObject({ columns: [{ column: 'todo', total: 1, cards: [{}] }] });
	for (const wrong of [
		{ column: 'done' },
		{ ...page, limit: 51 },
		{ ...page, offset: -1 },
		{ ...page, column: 'x' }
	])
		await expect(ask('homeTasksBoard', wrong)).rejects.toMatchObject({ code: 'invalid-message' });
});

test.each([1, 2])('a page retries once when its selected card moves %i time(s)', async (moves) => {
	const { createHomeReads } =
		await import('../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeReads');
	const rows = ['first', 'second', 'third'].map((id) => task(id));
	const { fetcher, asked } = mac(rows);
	let selections = 0;
	const reads = createHomeReads((async (target, init) => {
		if (new URL(String(target)).pathname === '/home-details') {
			if (selections < moves) rows[selections].status = 'done';
			selections++;
		}
		return fetcher(target, init);
	}) as typeof fetch);
	const page = await reads.homeTasksBoard({ version: 1, column: 'todo', offset: 0, limit: 1 });
	expect(asked.filter((path) => path === '/home-items')).toHaveLength(2);
	expect(asked.filter((path) => path === '/hidden-items')).toHaveLength(2);
	expect(asked.filter((path) => path.startsWith('/runs?'))).toHaveLength(2);
	expect(selections).toBe(2);
	if (moves === 1)
		expect(page).toMatchObject({
			status: 'ready',
			columns: [{ total: 2, cards: [{ row: { itemId: 'second' } }] }]
		});
	else expect(page).toEqual({ version: 1, status: 'unavailable' });
});

test('the final page of a column keeps the true total, shows the last row once, and past-end is empty', async () => {
	const todo = Array.from({ length: 51 }, (_, index) =>
		task(`todo-${index}`, { updated_at: new Date(now - index * 1000).toISOString() })
	);
	const done = Array.from({ length: 3 }, (_, index) =>
		task(`done-${index}`, {
			status: 'done',
			updated_at: new Date(now - index * 1000).toISOString()
		})
	);
	const { ask } = mac([...todo, ...done]);
	const first = payload.parseTasksBoard(
		await ask('homeTasksBoard', { column: 'todo', offset: 0, limit: 50 })
	);
	const final = payload.parseTasksBoard(
		await ask('homeTasksBoard', { column: 'todo', offset: 50, limit: 50 })
	);
	const pastEnd = payload.parseTasksBoard(
		await ask('homeTasksBoard', { column: 'todo', offset: 51, limit: 50 })
	);
	const expected = todo.map(({ id }) => id as string);
	const lastId = expected[expected.length - 1];
	expect(first?.unreadable).toBe(0);
	expect(first?.columns).toHaveLength(1);
	expect(first?.columns[0]).toMatchObject({ column: 'todo', offset: 0, total: 51 });
	expect(final?.unreadable).toBe(0);
	expect(final?.columns).toHaveLength(1);
	expect(final?.columns[0]).toMatchObject({ column: 'todo', offset: 50, total: 51 });
	expect(pastEnd?.unreadable).toBe(0);
	expect(pastEnd?.columns).toEqual([{ column: 'todo', offset: 51, total: 51, cards: [] }]);
	const firstIds = cardsOf(first).map(({ row }) => row.itemId);
	const finalIds = cardsOf(final).map(({ row }) => row.itemId);
	const pastEndIds = cardsOf(pastEnd).map(({ row }) => row.itemId);
	expect(firstIds).toEqual(expected.slice(0, 50));
	expect(finalIds).toEqual([lastId]);
	expect(pastEndIds).toEqual([]);
	const allIds = [...firstIds, ...finalIds, ...pastEndIds];
	expect(allIds).toEqual(expected);
	expect(allIds.filter((id) => id === lastId)).toHaveLength(1);
});
