import { afterEach, expect, test, vi } from 'vitest';
import type { HomeOpenAsk } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { HomeTaskCard, HomeTaskColumn } from '$reports/lib/projects-sessions/hub-home/homeTaskCards.types';
import { createTasksLive, type TasksClient } from '../../src/lib/preview/tasks-live';

const at = '2026-02-01T00:00:00Z';
const stamp = { readAt: at, changedAt: at };
const target = { itemId: 'a', agentId: 'p', question: 'Which?' };
const ask: HomeOpenAsk = {
	...target, agentName: 'Pilot', title: 'Test', since: at,
	options: [{ label: 'One', effect: 'First' }, { label: 'Two', effect: 'Second' }]
};
function card(itemId: string, column: HomeTaskColumn = 'todo'): HomeTaskCard {
	const missing = { outcome: null, stage: null, now: null, owner: null, computer: null, model: null, startedAt: null };
	return {
		column, kind: 'task', project: 'p',
		row: { ...missing, itemId, key: itemId, title: itemId, state: 'queued', status: 'open', updatedAt: at }
	};
}
function ready<T>(value: T) {
	return { state: 'ready' as const, value, linked: 1, answered: 1 };
}
function board(cards: HomeTaskCard[], offset = 0, unreadable = 0) {
	return ready({ ...stamp, unreadable, columns: [{ column: 'todo' as const, cards, offset, total: 45 }] });
}
function setup(question = ask) {
	const client = {
		tasksBoard: vi.fn<TasksClient['tasksBoard']>().mockResolvedValue(board([card('a')])),
		taskDetail: vi.fn<TasksClient['taskDetail']>().mockResolvedValue(ready({ ...stamp, task: null })),
		openAsks: vi.fn<TasksClient['openAsks']>().mockResolvedValue(ready({ asks: [question], total: 1, unreadable: 0, readAt: at })),
		send: vi.fn<TasksClient['send']>().mockImplementation(async ({ id }) => ({ id, status: 'sent' }))
	};
	const resolve = (status: string) => 'catalog ' + status;
	const live = createTasksLive(client, resolve, () => 'mock-id');
	return { client, live };
}
afterEach(() => vi.unstubAllGlobals());

test('MOCK uses only the injected client, no network or paid provider', async () => {
	const network = vi.fn();
	for (const name of ['fetch', 'WebSocket', 'XMLHttpRequest', 'EventSource']) vi.stubGlobal(name, network);
	const { live } = setup();
	await live.refresh();
	await live.detail('a');
	await live.answers.submit(ask, 1);
	expect(live.answers.get('a')?.phase).toBe('sent');
	expect(network).not.toHaveBeenCalled();
});

test('pages by source position despite rejected and overlapping rows', async () => {
	const { client, live } = setup();
	client.tasksBoard
		.mockResolvedValueOnce(board([{ ...card('a'), held: true, rest: 'queued', unknownStatus: true, ask }], 0, 19))
		.mockResolvedValueOnce(board([card('a'), card('b')], 20, 18))
		.mockResolvedValueOnce(board([card('c')], 40));
	await live.refresh();
	await live.more('todo');
	await live.more('todo');
	await live.more('todo');
	expect(client.tasksBoard.mock.calls).toEqual([
		[],
		[{ column: 'todo', offset: 20, limit: 20 }],
		[{ column: 'todo', offset: 40, limit: 20 }]
	]);
	expect(live.board).toMatchObject({
		state: 'partial',
		unreadable: 37,
		readAt: at,
		columns: [{ total: 45, offset: 45 }],
		asks: [],
		sampleMode: false
	});
	expect(live.board?.tasks.map((t) => t.id)).toEqual(['a', 'b', 'c']);
	expect(live.board?.tasks[0]).toMatchObject({ held: true, rest: 'queued', unknownStatus: true, status: 'catalog open', owner: null });
});

test('does not let a late page overwrite a refresh', async () => {
	const { client, live } = setup();
	await live.refresh();
	const page = Promise.withResolvers<ReturnType<typeof board>>();
	client.tasksBoard.mockReturnValueOnce(page.promise);
	const old = live.more('todo');
	await live.refresh();
	page.resolve(board([card('late')], 20));
	await old;
	expect(live.board?.tasks.map((t) => t.id)).toEqual(['a']);
});

test.each([
	'not-connected',
	'none-linked',
	'list-unreadable',
	'no-answer',
	'update-app',
	'update-page',
	'tracker-unreadable'
] as const)('distinguishes %s from empty', async (state) => {
	const { client, live } = setup();
	client.tasksBoard.mockResolvedValueOnce({ state });
	client.taskDetail.mockResolvedValueOnce({ state });
	await live.refresh();
	await live.detail('a');
	expect(live.board).toMatchObject({ state, loadError: state, readAt: null });
	expect(live.current?.state).toBe(state);
});

test('neutral detail, newest note first, no made-up fields, discard races and sign-out replies', async () => {
	const { live, client } = setup();
	const late = Promise.withResolvers<Awaited<ReturnType<TasksClient['taskDetail']>>>();
	client.taskDetail.mockReturnValueOnce(late.promise);
	const old = live.detail('a');
	const notes = [{ at: '2026-01-01T00:00:00Z', text: 'older' }, { at, text: 'new' }];
	const task = { card: card('b'), ask: null, notes };
	client.taskDetail.mockResolvedValueOnce(ready({ ...stamp, task }));
	await live.detail('b');
	late.resolve(ready({ ...stamp, task: null }));
	await old;
	expect(live.current?.props).toEqual({ title: 'b', project: 'p', status: 'catalog open', latestNote: 'new', startedAt: null });
	expect(live.current?.notes.map((n) => n.text)).toEqual(['new', 'older']);
	client.taskDetail.mockResolvedValueOnce({ state: 'no-answer' });
	await live.detail('b');
	expect(live.current).toMatchObject({ stale: true, props: { title: 'b' } });
	await live.detail('b');
	expect(live.current?.props).toBeNull();
	const pending = live.refresh();
	live.signOut();
	await pending;
	expect(live.board).toBeUndefined();
	expect(live.current).toBeUndefined();
});

test('keeps last good only for this session', async () => {
	const { client, live } = setup();
	await live.refresh();
	client.tasksBoard.mockRejectedValueOnce(Error());
	await live.refresh();
	expect(live.board).toMatchObject({ state: 'no-answer', stale: true, readAt: at, tasks: [{ id: 'a' }] });
	expect(setup().live.board).toBeUndefined();
	live.signOut();
	await live.refresh();
	expect(live.board).toBeUndefined();
});

test.each(['deploy', 'money', 'secret'] as const)('requires a separate confirmation for %s', async (confirm) => {
	const sensitive = { ...ask, confirm };
	const { live, client } = setup(sensitive);
	await live.answers.submit(sensitive, 'One');
	await live.answers.confirm('a');
	expect(client.send).not.toHaveBeenCalled();
	await live.answers.submit(sensitive, 1);
	expect(live.answers.get('a')).toMatchObject({ phase: 'pending', option: 2, text: 'Two' });
	expect(client.send).not.toHaveBeenCalled();
	await live.answers.confirm('a');
	expect(client.send).toHaveBeenCalledExactlyOnceWith({
		...target, id: 'mock-id', kind: 'answer', option: 2, text: 'Two', confirmed: true
	});
});

test('refuses stale choices and preserves draft when unavailable or unreadable', async () => {
	const { live, client } = setup({ ...ask, options: [...ask.options].reverse() });
	client.openAsks
		.mockResolvedValueOnce({ state: 'no-answer' })
		.mockResolvedValueOnce(ready({ asks: [], unreadable: 1, total: 1, readAt: at }));
	await live.answers.submit(ask, 0);
	expect(live.answers.get('a')).toMatchObject({ text: 'One', error: 'no-answer' });
	await live.answers.retry('a');
	expect(live.answers.get('a')?.error).toBe('unreadable');
	await live.answers.retry('a');
	expect(live.answers.get('a')?.error).toBe('stale');
	expect(client.send).not.toHaveBeenCalled();
});

test('no automatic resend, explicit retry uses the original message', async () => {
	const { client, live } = setup();
	client.send.mockRejectedValueOnce(Error());
	await live.answers.submit(ask, 'my draft');
	await live.refresh();
	expect(client.send).toHaveBeenCalledTimes(1);
	expect(live.answers.get('a')).toMatchObject({ phase: 'unconfirmed', text: 'my draft' });
	await live.answers.retry('a');
	expect(client.send.mock.calls[1]).toEqual(client.send.mock.calls[0]);
	expect(client.openAsks).toHaveBeenCalledTimes(2);
});
test('sign-out invalidates a pending preflight', async () => {
	const { client, live } = setup();
	const pending = live.answers.submit(ask, 0);
	const doubleTap = live.answers.submit(ask, 1);
	live.signOut();
	await doubleTap;
	await pending;
	expect(client.send).not.toHaveBeenCalled();
	expect(live.answers.get('a')).toBeUndefined();
});

test('independent columns keep their totals through concurrent paging', async () => {
	const { client, live } = setup();
	const order: HomeTaskColumn[] = ['needs-you', 'blocked', 'progress', 'todo', 'done'];
	const columns = order.map((column) => ({ column, offset: 0, total: 22, cards: [card(column, column)] }));
	client.tasksBoard.mockImplementation(async (page) =>
		ready({
			...stamp,
			unreadable: 0,
			columns: page ? [{ ...page, total: 22, cards: [card(page.column + '2', page.column)] }] : columns
		})
	);
	await live.refresh();
	await Promise.all([live.more('progress'), live.more('done'), live.more('progress')]);
	expect(live.board?.columns.map((c) => c.offset)).toEqual([20, 20, 22, 20, 22]);
	expect(live.board?.tasks).toHaveLength(7);
	expect(client.tasksBoard).toHaveBeenCalledTimes(3);
});
test('unreadable is different from a readable empty result', async () => {
	const { client, live } = setup();
	client.tasksBoard.mockResolvedValueOnce(board([], 0, 20)).mockResolvedValueOnce(ready({ ...stamp, columns: [], unreadable: 0 }));
	await live.refresh();
	expect(live.board?.state).toBe('unreadable');
	await live.refresh();
	expect(live.board?.state).toBe('ready');
});
