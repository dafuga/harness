import type { Row } from '../support/linkedReadsMac.types';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createHomeReads } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeReads';
import { shareSources } from '../../../reports/src/lib/projects-sessions/hub-home/shareSources';
import { homeReadMethods } from '../../../remote/src/models/networking-security/RemoteValues';
import * as payload from '../../src/routes/api/hub-home/linkedReadPayload';
import { now, recent, tomorrow, task, question, mac, fieldsOf } from '../support/linkedReadsMac';

beforeEach(() => void vi.useFakeTimers({ now, toFake: ['Date'] }));
afterEach(() => void vi.useRealTimers());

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
	expect(await reads('homeTasksBoard')).toEqual([all, '/items/plan1,seen/attachments/pictures']);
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
