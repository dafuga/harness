import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createHomeLive, mapHomeLive, type HomeReads } from '../../src/lib/preview/home-live';
import * as payload from '../../src/routes/api/hub-home/linkedReadPayload';
import { mac, now, question, recent, task, tomorrow } from '../support/linkedReadsMac';

const readAt = new Date(now).toISOString();
const stamp = { readAt, changedAt: recent, unreadable: 0 };

beforeEach(() => {
	vi.useFakeTimers({ now, toFake: ['Date'] });
	vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Unexpected network')));
});
afterEach(() => {
	const network = globalThis.fetch;
	vi.unstubAllGlobals();
	vi.useRealTimers();
	expect(network).not.toHaveBeenCalled();
});

function ready<T>(value: T | null) {
	if (!value) throw new Error('Invalid invented fixture');
	return { state: 'ready', linked: 1, answered: 1, value } as const;
}

function reads() {
	const agents = payload.parseAgents({
		...stamp,
		total: 2,
		agents: ['working', 'idle'].map((state, index) => ({
			id: 'agent' + index,
			name: 'Agent',
			state,
			sessions: 0,
			itemId: null,
			task: 'Invented work',
			machine: null,
			model: null,
			since: recent,
			question: null,
			messages: []
		}))
	});
	const reminders = [recent, readAt, tomorrow].map((at) => ({
		itemId: at,
		title: 'Invented reminder',
		at,
		repeats: null,
		updatedAt: recent
	}));
	return {
		openAsks: ready({ readAt: recent, unreadable: 0, total: 105, asks: [] }),
		tasksBoard: ready(
			payload.parseTasksBoard({
				...stamp,
				columns: [
					{ column: 'blocked', cards: [], offset: 0, total: 29 },
					{ column: 'needs-you', cards: [], offset: 0, total: 7 },
					{ column: 'progress', cards: [], offset: 0, total: 0 }
				]
			})
		),
		agents: ready(agents),
		reminders: ready({ ...stamp, reminders, total: reminders.length })
	} satisfies HomeReads;
}

function client() {
	const data = reads();
	return {
		openAsks: vi.fn(async (): Promise<HomeReads['openAsks']> => data.openAsks),
		tasksBoard: vi.fn(async () => data.tasksBoard),
		agents: vi.fn(async () => data.agents),
		reminders: vi.fn(async () => data.reminders)
	};
}

test('one refresh shares four narrow reads and passes only counts and source time', async () => {
	const source = client();
	const live = createHomeLive(source);
	const pending = live.refresh();
	expect(live.refresh()).toBe(pending);
	expect(await pending).toEqual({
		computers: null,
		quota: null,
		overview: {
			activeTasksCount: 0,
			blockedTasksCount: 29,
			needsYouCount: 105,
			activeAgentsCount: 1,
			upcomingRemindersCount: 1,
			syncedAt: recent
		}
	});
	for (const read of Object.values(source)) expect(read).toHaveBeenCalledExactlyOnceWith();
});

test('filtered counts require complete readable lists and all linked answers', () => {
	const data = reads();
	data.agents.value.total = 51;
	data.reminders.value.total = 101;
	data.tasksBoard.value.columns.splice(0, 1);
	const page = mapHomeLive({ ...data, openAsks: { ...data.openAsks, linked: 2 } });
	expect(page.overview).toEqual({
		activeTasksCount: 0,
		blockedTasksCount: null,
		needsYouCount: null,
		activeAgentsCount: null,
		upcomingRemindersCount: null,
		syncedAt: null
	});
});

test('unreadable rows, missing sources and invalid observations never become empty or fresh', () => {
	const data = reads();
	data.agents.value.unreadable = 1;
	data.reminders.value.readAt = 'invalid';
	const page = mapHomeLive({
		...data,
		tasksBoard: { state: 'update-app' },
		openAsks: { state: 'none-linked' }
	});
	expect(Object.values(page.overview).every((value) => value === null)).toBe(true);
});

test('failed refresh discards stale figures and error content while retaining independent totals', async () => {
	const source = client();
	const live = createHomeLive(source);
	await live.refresh();
	source.openAsks.mockResolvedValueOnce({ state: 'update-page' });
	source.agents.mockRejectedValueOnce(new Error('Invented private text'));
	const page = await live.refresh();
	expect(page?.overview).toMatchObject({
		needsYouCount: null,
		activeAgentsCount: null,
		blockedTasksCount: 29,
		syncedAt: null
	});
	expect(JSON.stringify(page)).not.toContain('Invented');
});

test('signout suppresses outstanding results and prevents new reads', async () => {
	const source = client();
	const live = createHomeLive(source);
	const pending = live.refresh();
	live.close();
	expect(await pending).toBeNull();
	expect(await live.refresh()).toBeNull();
	for (const read of Object.values(source)) expect(read).toHaveBeenCalledTimes(1);
});

test('guarded producers exclude hidden work before totals and cap visible cards and asks', async () => {
	const shown = Array.from({ length: 103 }, (_, i) => task('ask' + i, question));
	const blocked = Array.from({ length: 23 }, (_, i) => task('block' + i, { status: 'blocked' }));
	const { ask } = mac([
		...shown,
		...blocked,
		task('privateask', { ...question, sensitive: true }),
		task('privateblock', { status: 'blocked', sensitive: true })
	]);
	const openAsks = ready(payload.parseLinkedOpenAsks(await ask('homeOpenAsks')));
	const tasksBoard = ready(payload.parseTasksBoard(await ask('homeTasksBoard')));
	expect(openAsks.value.asks).toHaveLength(100);
	expect(tasksBoard.value.columns.find((part) => part.column === 'blocked')?.cards).toHaveLength(
		20
	);
	const page = mapHomeLive({ ...reads(), openAsks, tasksBoard });
	expect(page.overview).toMatchObject({ needsYouCount: 103, blockedTasksCount: 23 });
});
