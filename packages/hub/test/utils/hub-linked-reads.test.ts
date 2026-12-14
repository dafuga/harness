import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createHomeReads } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeReads';
import { shareSources } from '../../../reports/src/lib/projects-sessions/hub-home/shareSources';
import { homeReadMethods } from '../../../remote/src/models/networking-security/RemoteValues';
import { buildHomeLiveOverview } from '../../../reports/src/lib/projects-sessions/hub-home/homeLiveOverview';
import { readTrackerSources } from '../../../reports/src/lib/projects-sessions/project-overview/projectOverviewTracker';
import {
	formatHubMessageNote,
	formatHubReplyNote
} from '../../../../src/utils/projects-sessions/hubSessionMessages';
import * as payload from '../../src/routes/api/hub-home/linkedReadPayload';
import { recordedTracker, recordedTrackerFetch } from '../support/recordedTracker';

const now = Date.parse('2026-11-26T12:00:00.000Z');
const recent = new Date(now - 60_000).toISOString();
const tomorrow = new Date(now + 86_400_000).toISOString();
beforeEach(() => void vi.useFakeTimers({ now, toFake: ['Date'] }));
afterEach(() => void vi.useRealTimers());

type Row = Record<string, unknown>;
const task = (id: string, change: Row = {}): Row => ({
	id,
	title: `Invented ${id}`,
	status: 'open',
	kind: 'task',
	agent: 'harness',
	updated_at: recent,
	sensitive: false,
	deleted: false,
	...change
});
const question = {
	status: 'blocked',
	needs_daniel: true,
	resolved: false,
	question: 'Invented question?',
	options: [
		{ label: 'Yes', effect: 'Go on', recommended: true },
		{ label: 'No', effect: 'Stop' }
	]
};

/** The Mac's own handlers over a recorded Tracker, with JSON between as on the wire. */
function mac(extra: Row[] = [], recorded = false) {
	const tracker = recordedTracker();
	const items = [...(recorded ? tracker.items : []), ...extra];
	const answers = recordedTrackerFetch({ ...tracker, items } as typeof tracker);
	/** The filters of the Tracker's own list and item addresses, as far as these reads use them. */
	const listed = (search: URLSearchParams) =>
		(items as Row[]).filter(
			(item) =>
				(!search.has('flagged') || (item.needs_daniel && !item.resolved)) &&
				['kind', 'agent', 'parent'].every(
					(key) => !search.has(key) || item[key] === search.get(key)
				)
		);
	const asked: string[] = [];
	const fetcher = (async (target: string | URL | Request) => {
		const { pathname, search, searchParams } = new URL(String(target));
		asked.push(pathname + search);
		if (pathname === '/items') return Response.json(listed(searchParams));
		if (pathname.startsWith('/items/')) {
			const item = (items as Row[]).find(({ id }) => pathname === `/items/${id}`);
			return item ? Response.json(item) : Response.json({ error: 'no item' }, { status: 404 });
		}
		if (pathname === '/autolaunch/preference') return new Response(null, { status: 404 });
		return answers(target);
	}) as typeof fetch;
	const reads = createHomeReads(fetcher);
	const ask = async (method: keyof typeof reads, fields: Row = {}) =>
		JSON.parse(JSON.stringify(await reads[method]({ version: 1, ...fields })));
	return { ask, asked, fetcher };
}

const detail = { itemId: 'seen' };
const fieldsOf = (method: string) => (method === 'homeTaskDetail' ? detail : {});

test('every read method has a handler, and each refuses anything it does not know', async () => {
	const reads = createHomeReads(mac().fetcher);
	expect(Object.keys(reads).sort()).toEqual([...homeReadMethods].sort());
	for (const method of homeReadMethods) {
		const fields = fieldsOf(method);
		const code = (input: Row) => reads[method](input).catch((error) => error.code);
		expect(await code({ ...fields })).toBe('invalid-message');
		expect(await code({ ...fields, version: 1, project: 'x' })).toBe('invalid-message');
		expect(await code({ ...fields, version: 2 })).toBe('unknown-method');
	}
	for (const itemId of ['', '../status', 'a b', 7, null])
		await expect(reads.homeTaskDetail({ version: 1, itemId })).rejects.toMatchObject({
			code: 'invalid-message'
		});
});

const all = '/items?status=all&limit=-1';
test('each operation asks the Tracker for its own items, never for all of them', async () => {
	const { ask, asked } = mac([task('seen'), task('plan1', { kind: 'plan' })]);
	const reads = async (method: (typeof homeReadMethods)[number]) => {
		asked.length = 0;
		await ask(method, fieldsOf(method));
		return asked.filter((path) => path.startsWith('/items'));
	};
	expect(await reads('homeOpenAsks')).toEqual(['/items?flagged=1&limit=-1']);
	expect(await reads('homeTaskDetail')).toEqual(['/items/seen']);
	expect(await reads('homeChiefMessages')).toEqual([
		'/items?kind=plan&agent=cos&status=all&limit=-1'
	]);
	expect(await reads('homePlans')).toEqual([
		'/items?kind=plan&status=all&limit=-1',
		'/items?parent=plan1&status=all&limit=-1'
	]);
	expect(await reads('homeTasksBoard')).toEqual([all]);
	expect(await reads('homeAgents')).toEqual([]);
	expect(await reads('homeReminders')).toEqual([]);
});

test('the one full read is shared, let go after 30 seconds and after a write, never kept on failure', async () => {
	vi.useRealTimers();
	vi.useFakeTimers({ now, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
	let works = true;
	const read = vi.fn(async () => (works ? { items: [], runs: [], machines: [] } : null));
	const shared = shareSources(read);
	await Promise.all([shared.read(), shared.read()]);
	await vi.advanceTimersByTimeAsync(29_000);
	await shared.read();
	expect(read).toHaveBeenCalledTimes(1);
	await vi.advanceTimersByTimeAsync(1_000);
	await shared.read();
	expect(read).toHaveBeenCalledTimes(2);
	shared.expire();
	works = false;
	expect(await shared.read()).toBeNull();
	await shared.read();
	expect(read).toHaveBeenCalledTimes(4);
});

test('a read that was under way when something was sent is not kept', async () => {
	let finish: (value: null | { items: []; runs: []; machines: [] }) => void = () => undefined;
	const read = vi.fn(
		() => new Promise<{ items: []; runs: []; machines: [] } | null>((done) => (finish = done))
	);
	const shared = shareSources(read);
	const before = shared.read();
	shared.expire();
	finish({ items: [], runs: [], machines: [] });
	await before;
	void shared.read();
	expect(read).toHaveBeenCalledTimes(2);
});

test('a Tracker that cannot be read is said so by every operation', async () => {
	const reads = createHomeReads((async () => {
		throw new Error('refused');
	}) as unknown as typeof fetch);
	for (const method of homeReadMethods)
		expect(await reads[method]({ version: 1, ...fieldsOf(method) })).toEqual({
			version: 1,
			status: 'unavailable'
		});
	const unavailable = { version: 1, status: 'unavailable' };
	const { parseLinkedOpenAsks: asks, ...others } = payload;
	for (const parse of [asks, ...Object.values(others)]) expect(parse(unavailable)).toBeNull();
});

const hiding = [
	['private', { sensitive: true }],
	['deleted', { deleted: true }],
	['ignored', { status: 'ignored' }]
] as const;
test.each(hiding)('a %s item is in no answer', async (_name, change) => {
	const secret = { title: 'Hidden words', notes_log: [{ at: recent, text: 'Hidden words' }] };
	const { ask } = mac([
		task('seen'),
		task('hidden1', { ...question, ...secret, ...change }),
		task('hidden2', { ...secret, kind: 'plan', ...change }),
		task('hidden3', { ...secret, kind: 'reminder', remind_at: tomorrow, ...change }),
		task('hidden4', {
			title: 'Hub chat with Chief of Staff',
			agent: 'cos',
			kind: 'plan',
			notes_log: [{ at: recent, text: 'Hub message: Hidden words' }],
			...change
		})
	]);
	for (const method of homeReadMethods)
		expect(JSON.stringify(await ask(method, fieldsOf(method)))).not.toMatch(/hidden/i);
	expect(await ask('homeTaskDetail', { itemId: 'hidden1' })).toMatchObject({ task: null });
});

test('a personal item is listed under reminders only', async () => {
	const personal = { agent: 'personal', kind: 'reminder', remind_at: tomorrow };
	const { ask } = mac([task('seen'), task('mine', { ...personal, title: 'Water the plant' })]);
	for (const method of homeReadMethods) {
		const text = JSON.stringify(await ask(method, fieldsOf(method)));
		expect(/plant/i.test(text)).toBe(method === 'homeReminders');
	}
	const read = payload.parseReminders(await ask('homeReminders'));
	expect(read).toMatchObject({
		total: 1,
		unreadable: 0,
		reminders: [{ itemId: 'mine', at: tomorrow }]
	});
	expect(await ask('homeTaskDetail', { itemId: 'mine' })).toMatchObject({ task: null });
});

type Board = NonNullable<ReturnType<typeof payload.parseTasksBoard>>;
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
	const out = [task('gone', { status: 'ignored' }), task('secret', { sensitive: true })];
	const { ask } = mac([...items, ...out, task('removed', { deleted: true })]);
	const board = payload.parseTasksBoard(await ask('homeTasksBoard'));
	expect(board).toMatchObject({ unreadable: 0, leftOut: { ignored: 1, private: 1 } });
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
	const { ask } = mac([...done, task('waiting')]);
	const first = payload.parseTasksBoard(await ask('homeTasksBoard'));
	const start = first?.columns.find(({ column }) => column === 'done');
	const page = { column: 'done', offset: 20, limit: 50 };
	const more = payload.parseTasksBoard(await ask('homeTasksBoard', page));
	expect(more?.columns).toMatchObject([{ column: 'done', offset: 20, total: 65 }]);
	const ids = [start, more?.columns[0]].flatMap((part) =>
		part?.cards.map((card) => card.row.itemId)
	);
	expect(ids).toEqual(done.map(({ id }) => id));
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

test('a task is read with its newest notes and its open question', async () => {
	const notes = Array.from({ length: 25 }, (_, index) => ({
		at: new Date(now - (30 - index) * 60_000).toISOString(),
		text: `Invented note ${index}`
	}));
	const automated = { at: recent, text: 'watchdog: nothing new' };
	const { ask } = mac([
		task('seen', { ...question, notes_log: [...notes, automated] }),
		task('other')
	]);
	const read = payload.parseTaskDetail(await ask('homeTaskDetail', detail));
	expect(read?.task).toMatchObject({
		card: { column: 'needs-you', row: { itemId: 'seen', title: 'Invented seen' } },
		ask: { itemId: 'seen', question: 'Invented question?' }
	});
	expect(read?.task?.notes).toHaveLength(20);
	expect(read?.task?.notes[0].text).toBe('Invented note 24');
	expect(
		payload.parseTaskDetail(await ask('homeTaskDetail', { itemId: 'nothere' }))?.task
	).toBeNull();
	const plain = payload.parseTaskDetail(await ask('homeTaskDetail', { itemId: 'other' }));
	expect(plain?.task).toMatchObject({ ask: null, notes: [] });
});

test('the Chief of Staff chat holds messages with their replies, not progress notes', async () => {
	const id = 'chatcos234-1a2b3c4d';
	const chat = task('chatcos234', {
		title: 'Hub chat with Chief of Staff',
		agent: 'cos',
		kind: 'plan',
		notes_log: [
			{
				at: '2026-11-26T11:00:00.000Z',
				text: formatHubMessageNote(id, { kind: 'cos' }, 'Ship it')
			},
			{ at: '2026-11-26T11:01:00.000Z', text: formatHubReplyNote(id, 'Shipping now.') },
			{ at: '2026-11-26T11:02:00.000Z', text: 'An ordinary progress note' }
		]
	});
	const read = payload.parseChiefMessages(await mac([chat]).ask('homeChiefMessages'));
	expect(read?.unreadable).toBe(0);
	expect(read?.messages).toMatchObject([
		{ from: 'you', text: 'Ship it', messageId: id },
		{ from: 'agent', text: 'Shipping now.', replyTo: id }
	]);
	const empty = payload.parseChiefMessages(await mac([task('seen')]).ask('homeChiefMessages'));
	expect(empty?.messages).toEqual([]);
	expect(payload.parsePlans(await mac([chat]).ask('homePlans'))).toMatchObject({
		plans: [],
		total: 0
	});
});

test('agents say who needs an answer, and Chief of Staff has its name', async () => {
	const { ask } = mac([
		task('seen', question),
		task('chief', { agent: 'cos', status: 'in_progress' }),
		task('loose', {
			agent: 'other',
			status: 'blocked',
			needs_daniel: true,
			question: 'No choices?'
		})
	]);
	const read = payload.parseAgents(await ask('homeAgents'));
	expect(read).toMatchObject({ total: 3, unreadable: 0 });
	const states = Object.fromEntries(read?.agents.map(({ name, state }) => [name, state]) ?? []);
	expect(states).toMatchObject({ harness: 'needs-you', 'Chief of Staff': 'idle' });
	expect(states.other).not.toBe('needs-you');
	const recorded = payload.parseAgents(await mac([], true).ask('homeAgents'));
	expect(recorded?.unreadable).toBe(0);
	expect(recorded?.agents.some((agent) => agent.state === 'working')).toBe(true);
});

test('plans come with their steps and counts, without their documents', async () => {
	const plans = Array.from({ length: 70 }, (_, index) => task(`plan${index}`, { kind: 'plan' }));
	plans[0] = task('plan0', {
		kind: 'plan',
		updated_at: new Date(now).toISOString(),
		stage: 'design',
		planning: { stage: 'design', artifacts: {}, approvals: {} }
	});
	const steps = [
		task('step1', { parent: 'plan0', status: 'done' }),
		task('step2', { parent: 'plan0' })
	];
	const answer = await mac([...plans, ...steps]).ask('homePlans');
	const read = payload.parsePlans(answer);
	expect(read).toMatchObject({ total: 70, unreadable: 0 });
	expect(read?.plans).toHaveLength(65);
	expect(read?.plans[0]).toMatchObject({ id: 'plan0', stage: 'design', total: 2, done: 1 });
	expect(answer.plans.some((plan: object) => 'planning' in plan)).toBe(false);
});

test('a row this Hub cannot read is counted and the others stay', async () => {
	const blocked = { status: 'blocked' };
	const { ask } = mac([task('seen', blocked), task('other', blocked)]);
	const answer = await ask('homeTasksBoard');
	answer.columns[1].cards[0].row.state = 'somewhere-new';
	const board = payload.parseTasksBoard(answer);
	expect(board).toMatchObject({ unreadable: 1 });
	expect(board?.columns[1]).toMatchObject({ column: 'blocked', total: 2, cards: [{}] });
	expect(() => payload.parseTasksBoard({ version: 1, status: 'ready' })).toThrow();
});
