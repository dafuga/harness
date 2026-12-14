import type { Row } from '../support/linkedReadsMac.types';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createHomeReads } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeReads';
import { shareSources } from '../../../reports/src/lib/projects-sessions/hub-home/shareSources';
import { homeReadMethods } from '../../../remote/src/models/networking-security/RemoteValues';
import * as payload from '../../src/routes/api/hub-home/linkedReadPayload';
import { now, task, mac, fieldsOf } from '../support/linkedReadsMac';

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

test('each operation asks the Tracker for its own items and for what is hidden', async () => {
	const { ask, asked } = mac([task('seen'), task('plan1', { kind: 'plan' })]);
	const reads = async (method: (typeof homeReadMethods)[number]) => {
		asked.length = 0;
		await ask(method, fieldsOf(method));
		return asked.filter((path) => /items/.test(path)).sort();
	};
	const hidden = '/hidden-items';
	expect(await reads('homeOpenAsks')).toEqual([hidden, '/items?flagged=1&limit=-1']);
	expect(await reads('homeTaskDetail')).toEqual([hidden, '/items/seen']);
	expect(await reads('homeChiefMessages')).toEqual([
		hidden,
		'/items?kind=plan&agent=cos&status=all&limit=-1'
	]);
	expect(await reads('homePlans')).toEqual([
		hidden,
		'/items?kind=plan&status=all&limit=-1',
		'/items?parent=plan1&status=all&limit=-1'
	]);
	expect(await reads('homeTasksBoard')).toEqual([hidden, '/items?status=all&limit=-1']);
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
