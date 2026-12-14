import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createHomeReads } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeReads';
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
	const asked: string[] = [];
	const fetcher = (async (target: string | URL | Request) => {
		const { pathname } = new URL(String(target));
		asked.push(pathname);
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

test.each(['homeOpenAsks', 'homeChiefMessages', 'homeReminders', 'homePlans'] as const)(
	'%s reads the items and nothing else',
	async (method) => {
		const { ask, asked } = mac([], true);
		expect(await ask(method)).toMatchObject({ version: 1, status: 'ready' });
		expect(asked).toEqual(['/items']);
	}
);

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

test('the board is the one Home shows, and the Hub can read all of it', async () => {
	const { ask, fetcher } = mac(
		[task('old', { status: 'done', updated_at: '2026-11-01T00:00:00.000Z' })],
		true
	);
	const board = payload.parseTasksBoard(await ask('homeTasksBoard'));
	const home = buildHomeLiveOverview(await readTrackerSources(fetcher, true), now).board;
	expect(board?.cards).toEqual(JSON.parse(JSON.stringify(home?.cards)));
	expect(board).toMatchObject({ total: home?.cards.length, unreadable: 0 });
	expect(new Set(board?.cards.map((card) => card.column))).toEqual(
		new Set(['todo', 'progress', 'blocked', 'done'])
	);
	expect(board?.cards.some((card) => card.row.itemId === 'old')).toBe(false);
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
		card: { column: 'blocked', row: { itemId: 'seen', title: 'Invented seen' } },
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
	const answer = await mac([task('seen'), task('other')]).ask('homeTasksBoard');
	answer.cards[0].column = 'somewhere-new';
	expect(payload.parseTasksBoard(answer)).toMatchObject({ total: 2, unreadable: 1, cards: [{}] });
	expect(() => payload.parseTasksBoard({ version: 1, status: 'ready' })).toThrow();
});
