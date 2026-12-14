import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { personalTasks, taskScopes } from '../../src/lib/preview/tasks-live/personalTasks';
import { LinkedComputersService } from '../../src/services/networking-security/LinkedComputersService';
import type { BrowserComputerService } from '../../src/services/networking-security/BrowserComputerService';
import type { BrowserApi } from '../../src/utils/browserApi';
import type { TasksClient } from '../../src/lib/preview/tasks-live';

const at = '2026-11-20T12:00:00.000Z';
const stamp = { readAt: at, changedAt: at };
const card = {
	column: 'todo' as const,
	project: 'Garden',
	kind: 'task',
	row: {
		key: 'item:garden',
		itemId: 'garden',
		title: 'Plant mint',
		state: 'queued' as const,
		status: 'open' as const,
		updatedAt: at,
		stage: null,
		owner: null,
		outcome: null,
		model: null,
		computer: null,
		startedAt: null,
		now: null
	}
};
const value = {
	...stamp,
	columns: [{ column: 'todo' as const, total: 1, offset: 0, cards: [card] }]
};
const work: TasksClient = {
	tasksBoard: async () => ({
		state: 'ready',
		value: { ...stamp, columns: [], unreadable: 0 },
		linked: 1,
		answered: 1
	}),
	taskDetail: async () => ({ state: 'no-answer' }),
	openAsks: async () => ({ state: 'no-answer' }),
	send: async () => null
};
function fixture() {
	const request = vi.fn<BrowserComputerService['request']>().mockResolvedValue(value);
	const link = { request, close: vi.fn() } as unknown as BrowserComputerService;
	const get = vi.fn().mockResolvedValue({ computers: [{ hostId: 'mock', online: true }] });
	const computers = new LinkedComputersService(
		{ get } as unknown as BrowserApi,
		'mock',
		() => link
	);
	const scopes = taskScopes(work, () => personalTasks(computers), String);
	return { get, request, computers, ...scopes };
}
beforeEach(() => {
	vi.stubGlobal(
		'fetch',
		vi.fn(() => {
			throw new Error('MOCK network forbidden');
		})
	);
});
afterEach(() => {
	expect(fetch).not.toHaveBeenCalled();
	vi.unstubAllGlobals();
});

test('MOCK scope change clears the board, ignores late detail and never issues a Work ask', async () => {
	const { taskSession, request, clearTasks } = fixture();
	const personal = taskSession('personal');
	await personal.refresh();
	expect(personal.board?.tasks[0].title).toBe('Plant mint');
	const delayed = Promise.withResolvers<unknown>();
	request.mockReturnValueOnce(delayed.promise);
	const pending = personal.detail('garden');
	await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
	const next = taskSession('work');
	expect(personal.board).toBeUndefined();
	await next.refresh();
	delayed.resolve({ ...stamp, task: { card, notes: [], ask: null } });
	await pending;
	expect(personal.current).toBeUndefined();
	expect(next.board?.tasks).toEqual([]);
	expect(request.mock.calls.map((call) => call[1])).toEqual([
		'personalTasksBoard',
		'personalTaskDetail'
	]);
	const again = taskSession('personal');
	expect(again.board).toBeUndefined();
	await again.refresh();
	clearTasks();
	expect(again.board).toBeUndefined();
});

test('MOCK sign-out while loading, unlinked and signed-out responses expose no rows or totals', async () => {
	const { taskSession, request, clearTasks, get } = fixture();
	const live = taskSession('personal');
	const delayed = Promise.withResolvers<unknown>();
	request.mockReturnValueOnce(delayed.promise);
	const pending = live.refresh();
	await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
	clearTasks();
	delayed.resolve(value);
	await pending;
	expect(live.board).toBeUndefined();
	for (const available of [false, true]) {
		if (available) get.mockResolvedValueOnce({ computers: [] });
		else get.mockRejectedValueOnce(new Error('Signed out'));
		const current = taskSession('personal');
		await current.refresh();
		expect(current.board?.columns).toEqual([]);
		expect(current.board?.tasks).toEqual([]);
	}
	expect(request).toHaveBeenCalledTimes(1);
});

test('MOCK a picture is bound to the original card, browser visit and linked Mac', async () => {
	const { computers, request } = fixture();
	const reader = personalTasks(computers);
	const result = await reader.tasksBoard();
	if (result.state !== 'ready') throw new Error('Expected ready');
	const key = 'faceba5e' + 'c'.repeat(56);
	const shown = Object.assign(result.value.columns[0].cards[0], { pictureIds: [key] });
	expect(await reader.readTaskPicture({ ...shown }, key)).toBeNull();
	const delayed = Promise.withResolvers<unknown>();
	request.mockReturnValueOnce(delayed.promise);
	const pending = reader.readTaskPicture(shown, key);
	expect(request.mock.calls[1].slice(0, 3)).toEqual([
		'mock',
		'personalTaskDetail',
		{ version: 1, itemId: 'garden', picture: key }
	]);
	reader.close();
	delayed.resolve({ images: { [key]: 'data:image/png;base64,AAAA' } });
	expect(await pending).toBeNull();
	expect(await reader.readTaskPicture(shown, key)).toBeNull();
});

test('MOCK rejects a Needs you payload on Personal and never falls back to Work', async () => {
	const { taskSession, request } = fixture();
	request.mockResolvedValueOnce({
		...stamp,
		columns: [{ ...value.columns[0], column: 'needs-you' }]
	});
	const live = taskSession('personal');
	await live.refresh();
	expect(live.board).toMatchObject({ state: 'tracker-unreadable', columns: [] });
	expect(request).toHaveBeenCalledTimes(1);
});

test('MOCK losing the link clears a previously visible board and detail', async () => {
	const { taskSession, get, request } = fixture();
	const live = taskSession('personal');
	await live.refresh();
	request.mockResolvedValueOnce({ ...stamp, task: { card, notes: [], ask: null } });
	await live.detail('garden');
	expect(live.current?.card?.title).toBe('Plant mint');
	get.mockResolvedValue({ computers: [] });
	await live.refresh();
	await live.detail('garden');
	expect(live.board?.columns).toEqual([]);
	expect(live.current?.card).toBeNull();
});

test('MOCK cannot override a live release through the query string', async () => {
	const { resolvePreviewDataMode } = await import('../../src/lib/preview/v13FirstRealPageRuntime');
	expect(
		resolvePreviewDataMode({ envMode: 'live', queryMode: 'sample', hostname: 'example.org' })
	).toBe('live');
});

test('MOCK one close, duplicate tap suppressed, undo on the exact same link', async () => {
	const { request, taskSession } = fixture();
	const live = taskSession('personal');
	request.mockResolvedValueOnce({
		...stamp,
		task: { card, notes: [], ask: null },
		permit: crypto.randomUUID()
	});
	await live.detail('garden');
	expect(live.canComplete?.('garden')).toBe(true);
	request.mockResolvedValueOnce({ status: 'closed', open: 2, permit: crypto.randomUUID() });
	const pending = live.complete!('garden', 'done');
	expect(await live.complete!('garden', 'done')).toEqual({ status: 'refused' });
	expect(await pending).toEqual({ status: 'closed', open: 2 });
	request.mockResolvedValueOnce({ status: 'reopened' });
	expect(await live.complete!('garden', 'undo')).toEqual({ status: 'reopened' });
	expect(request.mock.calls.map((x) => x[1])).toEqual([
		'personalTaskDetail',
		'personalCompletion',
		'personalCompletion'
	]);
	expect(taskSession('work').complete).toBeUndefined();
});

test.each(['offline', 'signed out', 'refused'])(
	'MOCK %s keeps the board without retry',
	async (mode) => {
		const { request, taskSession, clearTasks } = fixture();
		const live = taskSession('personal');
		await live.refresh();
		request.mockResolvedValueOnce({
			...stamp,
			task: { card, notes: [], ask: null },
			permit: crypto.randomUUID()
		});
		await live.detail('garden');
		if (mode === 'signed out') clearTasks();
		if (mode === 'offline') request.mockRejectedValueOnce(new Error('offline'));
		else request.mockResolvedValueOnce({ status: 'refused' });
		expect(await live.complete!('garden', 'done')).toEqual({
			status: mode === 'offline' ? 'uncertain' : 'refused'
		});
		expect(request).toHaveBeenCalledTimes(mode === 'signed out' ? 2 : 3);
		if (mode !== 'signed out') expect(live.board?.tasks[0].id).toBe('garden');
	}
);

test('Personal can send Feedback over its pinned link without opening Work', async () => {
	const { LinkedReadsService } =
		await import('../../src/services/networking-security/LinkedReadsService');
	const { linkedFeedback } =
		await import('../../src/components/projects-sessions/feedbackDelivery');
	const hostId = 'a'.repeat(40);
	const request = vi.fn().mockResolvedValue(value);
	const chat = vi.fn().mockResolvedValue({ status: 'sent', id: 'demo', itemId: 'abcde12345' });
	const link = { request, chat, close: vi.fn() } as unknown as BrowserComputerService;
	const api = {
		get: async () => ({ computers: [{ hostId, online: true }] })
	} as unknown as BrowserApi;
	const client = new LinkedReadsService(api, 'mock', () => link);
	const reader = client.personalTasks();
	expect((await reader.tasksBoard()).state).toBe('ready');
	const input = {
		kind: 'feedback' as const,
		id: 'demo',
		path: '/preview/tasks',
		width: 390,
		target: 'button',
		text: 'Personal',
		note: 'Invented example',
		picture: 'demo'
	};
	await linkedFeedback(client, hostId)(input);
	expect(chat).toHaveBeenCalledExactlyOnceWith(input);
	expect(request.mock.calls.map((call) => call[1])).toEqual(['personalTasksBoard']);
	reader.close();
	client.close();
});
