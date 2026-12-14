import { liveTracker, options } from '../support/liveTracker';
import { guardHidden } from '../../../reports/src/lib/projects-sessions/hub-home/hiddenGuard';
import { readHiddenItems } from '../../../reports/src/lib/projects-sessions/hub-home/readHiddenItems';
import { readTasksBoard } from '../../../reports/src/lib/projects-sessions/hub-home/readTasksBoard';
import { readAgents } from '../../../reports/src/lib/projects-sessions/hub-home/readAgents';
import { readReminders } from '../../../reports/src/lib/projects-sessions/hub-home/readReminders';
import { readTrackerSources } from '../../../reports/src/lib/projects-sessions/project-overview/projectOverviewTracker';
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
	expect(await reads('homeTasksBoard')).toEqual([hidden, '/home-items']);
	expect(await reads('homeAgents')).toEqual([hidden, '/home-items']);
	expect(await reads('homeReminders')).toEqual([hidden, '/reminder-items']);
});

test('activity is shared, let go after 30 seconds and after a write, never kept on failure', async () => {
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

const lists = ['homeTasksBoard', 'homeAgents', 'homeReminders'] as const;

test.each(lists)('%s asks for an app update on an older Tracker', async (method) => {
	const { fetcher } = mac([task('seen')]);
	const older = (async (url, init) =>
		/\/(home|reminder)-items$/.test(String(url))
			? new Response(null, { status: 404 })
			: fetcher(url, init)) as typeof fetch;
	await expect(createHomeReads(older)[method]({ version: 1 })).rejects.toMatchObject({
		code: 'unknown-method'
	});
});

function seed(live: ReturnType<typeof liveTracker>, size: number) {
	const note = live.store.database.prepare('INSERT INTO item_notes VALUES (?, ?, ?, ?)');
	const text = 'Invented progress '.repeat(size > 1000 ? 2340 : 2);
	for (let index = 0; index < size; index++) {
		const itemId = 'row' + String(index).padStart(5, '0');
		const status = ['open', 'in_progress', 'blocked', 'done'][index % 4];
		live.store.appendLocal({
			itemId,
			fields: {
				title: 'Invented work ' + index,
				status,
				agent: 'team' + (index % 7),
				...(index % 13 === 0 && { kind: 'reminder', remind_at: '2026-11-27T00:00:00Z' })
			}
		});
		note.run(itemId, '001795608000000-000000-fixture', 'fixture', text);
	}
	for (const agent of ['personal', 'family', 'hidden', 'deleted', 'ignored']) {
		live.store.appendLocal({
			itemId: agent,
			fields: {
				title: 'Zebra ' + agent,
				agent,
				status: agent === 'ignored' ? 'ignored' : 'open',
				sensitive: Number(agent === 'hidden'),
				deleted: Number(agent === 'deleted')
			}
		});
	}
	note.run('row00001', '001795608000000-000001-fixture', 'fixture', 'See Zebra family');
}

async function original(fetcher: typeof fetch, method: (typeof lists)[number]) {
	const [all, hidden] = await Promise.all([
		readTrackerSources(fetcher, true),
		readHiddenItems(fetcher)
	]);
	const clean = guardHidden(hidden).cleanSources(all, now);
	const data = { sources: async () => clean, items: async () => clean.items, now: () => now };
	const answer = await {
		homeTasksBoard: readTasksBoard,
		homeAgents: readAgents,
		homeReminders: readReminders
	}[method](data);
	return { version: 1, ...answer };
}

const measure = process.env.HUB_READ_BENCH === '1';
test('cold linked lists match full Tracker replies without loading the entire journal', async () => {
	const live = liveTracker();
	try {
		seed(live, measure ? 1500 : 100);
		expect(
			(await live.post('/items/row00002/flag', { question: 'Ship this?', options })).status
		).toBe(200);
		let bytes = 0;
		const fetcher = (async (input, init) => {
			const response = await live.fetcher(input, init);
			const body = await response.arrayBuffer();
			bytes += body.byteLength;
			return new Response(body, { status: response.status });
		}) as typeof fetch;
		for (const method of lists) {
			bytes = 0;
			const start = performance.now();
			const before = await original(fetcher, method);
			const previous = bytes;
			const elapsed = performance.now() - start;
			live.asked.length = bytes = 0;
			const at = performance.now();
			const after = await createHomeReads(fetcher)[method]({ version: 1 });
			const duration = performance.now() - at;
			if (measure) console.info({ method, previous, elapsed, bytes, duration });
			expect(after.status).toBe('ready');
			expect(after).toEqual(before);
			expect(JSON.stringify(after)).not.toMatch(/zebra/i);
			expect(live.asked).not.toContain('/items?status=all&limit=-1');
			expect(bytes).toBeLessThan(previous);
		}
	} finally {
		live.close();
	}
}, 30_000);
