import { test } from 'vitest';
import assert from 'node:assert/strict';
import { pageFor, notice, order } from '../output/HubTasksPage/HubTasksPage';
import type {
	Ask,
	Task,
	TasksLive,
	Phase,
	Column
} from '../output/HubTasksPage/HubTasksPage.types';

function fixture(confirm?: Ask['confirm']) {
	const ask: Ask = {
		itemId: 'demo',
		agentId: 'studio',
		agentName: 'Studio',
		title: 'Proof',
		question: 'Choose a finish?',
		since: '2026-01-01',
		options: [{ label: 'Matte', effect: 'Use matte paper' }],
		confirm
	};
	const task: Task = {
		id: 'demo',
		column: 'needs-you',
		project: 'Studio',
		title: 'Proof',
		status: 'Open',
		owner: null,
		computer: null,
		now: null,
		startedAt: null,
		updatedAt: '2026-01-01',
		kind: 'task'
	};
	const board = {
		columns: (['needs-you', 'blocked', 'progress', 'todo', 'done'] as Column[]).map((column) => ({
			column,
			cards: column === 'needs-you' ? [task] : [],
			offset: column === 'needs-you' ? 1 : 0,
			total: column === 'needs-you' ? 1 : 0
		})),
		asks: [ask],
		state: 'ready',
		stale: false,
		readAt: '2026-01-01',
		loadError: null,
		unreadable: 0
	};
	const sends: string[] = [];
	const pages: Column[] = [];
	const results: Phase[] = ['refused', 'unconfirmed', 'sent'];
	let draft: ReturnType<TasksLive['answers']['get']>;
	async function send() {
		if (!draft) throw Error();
		sends.push(draft.text);
		draft.phase = 'sending';
		await Promise.resolve();
		draft.phase = results.shift()!;
	}
	const live: TasksLive = {
		board,
		async refresh() {},
		async more(col) {
			pages.push(col);
		},
		async detail() {},
		answers: {
			async submit(q, choice) {
				draft = {
					phase: 'pending',
					text: typeof choice === 'number' ? q.options[choice].label : choice,
					option: typeof choice === 'number' ? choice + 1 : undefined
				};
				if (!q.confirm) await send();
			},
			get: () => draft,
			async confirm() {
				await send();
			},
			cancel() {
				draft = undefined;
			},
			async retry() {
				if (confirm) draft!.phase = 'pending';
				else await send();
			}
		}
	};
	return { page: pageFor(live), live, board, ask, task, sends, pages };
}

for (const category of [undefined, 'money', 'deploy', 'secret'] as const) {
	test((category ?? 'ordinary') + ' requires a second action on every attempt', async () => {
		const { page, ask, sends } = fixture(category);
		await page.stage(ask, 0);
		assert.equal(sends.length, 0);
		page.cancel(ask);
		await page.confirm(ask);
		assert.equal(sends.length, 0);
		await page.stage(ask, 0);
		for (const [index, phase] of ['refused', 'unconfirmed', 'sent'].entries()) {
			if (index) await page.retry(ask);
			assert.equal(page.reviewFor(ask)?.phase, 'pending');
			assert.equal(sends.length, index);
			assert.equal(page.snapshot().columns[0].cards.length, 1);
			const first = page.confirm(ask);
			assert.equal(page.reviewFor(ask)?.phase, 'sending');
			await Promise.all([first, page.confirm(ask)]);
			assert.equal(page.reviewFor(ask)?.phase, phase);
			assert.equal(sends.length, index + 1);
		}
		assert.equal(page.snapshot().columns[0].total, 0);
		assert.equal(page.snapshot().columns[0].cards.length, 0);
	});
}
test('typed answers are trimmed, bounded and never staged for sensitive questions', async () => {
	for (const category of ['secret', 'deploy', 'money', undefined] as const) {
		const { page, ask, sends } = fixture(category);
		for (const invalid of [' ', 'x'.repeat(2001), -1, 1, 0.5]) await page.stage(ask, invalid);
		assert.equal(page.reviewFor(ask), undefined);
		await page.stage(ask, '  Silk  ');
		assert.equal(sends.length, 0);
		await page.confirm(ask);
		assert.deepEqual(sends, category ? [] : ['Silk']);
	}
});
test('question changes, held status, duplicate asks and stale reads cannot authorize a retry', async () => {
	const { page, board, task, ask, sends } = fixture('money');
	await page.stage(ask, 0);
	await page.confirm(ask);
	board.asks = [{ ...ask, question: 'Another finish?' }];
	await page.retry(ask);
	await page.confirm(ask);
	assert.equal(page.reviewFor(board.asks[0]), undefined);
	board.asks = [ask, ask];
	assert.equal(page.snapshot().asks.size, 0);
	board.asks = [ask];
	task.held = true;
	assert.equal(page.snapshot().asks.size, 0);
	delete task.held;
	board.stale = true;
	await page.retry(ask);
	await page.confirm(ask);
	assert.equal(sends.length, 1);
});
test('one card, source totals, independent source offsets, no duplicate in-flight requests', async () => {
	const { page, board, task, pages } = fixture();
	board.columns[1].cards = [{ ...task, column: 'blocked' }];
	board.columns[1].total = 47;
	board.columns[1].offset = 20;
	board.columns[2].total = 21;
	board.columns[2].offset = 20;
	board.columns.reverse();
	assert.deepEqual(order, ['needs-you', 'todo', 'blocked', 'progress', 'done']);
	assert.deepEqual(
		page.snapshot().columns.map((c) => c.total),
		[1, 0, 47, 21, 0]
	);
	assert.equal(page.snapshot().columns.flatMap((c) => c.cards).length, 1);
	await Promise.all(order.concat('blocked').map((key) => page.read(key)));
	assert.deepEqual(pages, ['blocked', 'progress']);
});
test('all seven read failures have distinct notices', () => {
	assert.equal(
		new Set(
			[
				'not-connected',
				'none-linked',
				'list-unreadable',
				'no-answer',
				'update-app',
				'update-page',
				'tracker-unreadable'
			].map(notice)
		).size,
		7
	);
});
test('cancelling retry preserves uncertain delivery and requires another explicit confirmation', async () => {
	const { page, ask, sends } = fixture('deploy');
	await page.stage(ask, 0);
	await page.confirm(ask);
	await page.retry(ask);
	await page.confirm(ask);
	await page.retry(ask);
	page.cancel(ask);
	assert.equal(page.reviewFor(ask)?.phase, 'unconfirmed');
	await page.confirm(ask);
	assert.equal(sends.length, 2);
	await page.retry(ask);
	await page.confirm(ask);
	assert.equal(sends.length, 3);
});
test('sending the last visible ask preserves the next source page', async () => {
	const { page, board, ask, pages } = fixture();
	board.columns[0].total = 21;
	board.columns[0].offset = 20;
	await page.stage(ask, 0);
	await page.confirm(ask);
	await page.retry(ask);
	await page.confirm(ask);
	await page.retry(ask);
	await page.confirm(ask);
	const lane = page.snapshot().columns[0];
	assert.equal(lane.total, 20);
	assert.ok(lane.offset < lane.total);
	await page.read(lane.column);
	assert.deepEqual(pages, ['needs-you']);
});

test('instant choice disappears before delivery and comes back in place after refusal', async () => {
	const { page, ask, sends } = fixture(undefined);
	const pending = page.answerNow(ask, 0);
	assert.equal(page.snapshot().columns[0].cards.length, 0);
	await page.answerNow(ask, 0);
	await pending;
	assert.equal(sends.length, 1);
	assert.equal(page.snapshot().columns[0].cards[0].id, ask.itemId);
	assert.equal(page.reviewFor(ask)?.phase, 'refused');
});

test('instant choice cannot directly send a sensitive answer or a changed question', async () => {
	const { page, ask, sends } = fixture('deploy');
	await page.answerNow(ask, 0);
	await page.answerNow({ ...ask, confirm: undefined }, 0);
	assert.equal(sends.length, 0);
	assert.equal(page.snapshot().columns[0].cards.length, 1);
});
