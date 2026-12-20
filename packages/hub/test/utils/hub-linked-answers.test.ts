import { readTrackerSources } from '../../../reports/src/lib/projects-sessions/project-overview/projectOverviewTracker';
import { showsHomeChatTarget } from '../../src/services/networking-security/linkedHomeChat';
import {
	buildDoneMessage,
	buildUndoMessage
} from '../../src/components/projects-sessions/builtTasksDuetActions';
import { boardCardToDuetTask } from '../../src/components/projects-sessions/builtTasksDuetBoard';
import { expect, test } from 'vitest';
import { createHomeChatWriter } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeChatWriter';
import { chatInput } from '../../src/routes/api/hub-home/homePayload';
import {
	artwork,
	createWorkTask,
	linkedPage,
	askedAgent,
	liveTracker,
	options
} from '../support/liveTracker';

test.each([
	['a tap', undefined, { text: 'Ship it', option: 1 }, { answer: 'Ship it', answer_option: 1 }],
	['free text', undefined, { text: 'After lunch' }, { answer: 'After lunch' }],
	[
		'a confirmed tap',
		'deploy',
		{ text: 'Ship it', option: 1, confirmed: true },
		{ answer_option: 1 }
	],
	[
		'confirmed free text',
		'deploy',
		{ text: 'Ship it slowly', confirmed: true },
		{ answer: 'Ship it slowly' }
	]
] as [string, string | undefined, object, object][])(
	'%s on a live page is read from and written to the real Tracker, then leaves the list',
	async (_name, confirm, reply, stored) => {
		const tracker = liveTracker();
		try {
			await askedAgent(tracker, confirm);
			const page = linkedPage(tracker.fetcher);
			const shown = await page.openAsks();
			if (shown.state !== 'ready') throw new Error(shown.state);
			expect(shown.value).toMatchObject({ total: 1, unreadable: 0 });
			const [ask] = shown.value.asks;
			expect(ask).toMatchObject({ itemId: 'asked1', options, ...(confirm && { confirm }) });
			const { agentId, itemId, question } = ask;
			const id = crypto.randomUUID();
			const message = chatInput.parse({ id, agentId, itemId, question, kind: 'answer', ...reply });
			tracker.asked.length = 0;
			expect(await page.send(message)).toEqual({ id, status: 'sent' });
			expect(tracker.asked).toEqual(['/items/asked1', '/items/asked1/answer']);
			expect(tracker.items.get('asked1')).toMatchObject({
				needs_daniel: false,
				answered_by: 'Daniel via Hub',
				...stored
			});
			expect(await page.openAsks()).toMatchObject({
				state: 'ready',
				value: { asks: [], total: 0 }
			});
			expect(await page.send({ ...message, id: crypto.randomUUID() })).toBeNull();
		} finally {
			tracker.close();
		}
	}
);

test('an unconfirmed tap on a deploy question is refused by the Mac and stays open', async () => {
	const tracker = liveTracker();
	try {
		await askedAgent(tracker, 'deploy');
		const page = linkedPage(tracker.fetcher);
		const shown = await page.openAsks();
		if (shown.state !== 'ready') throw new Error(shown.state);
		const { agentId, itemId, question } = shown.value.asks[0];
		const id = crypto.randomUUID();
		const tap = {
			id,
			agentId,
			itemId,
			question,
			kind: 'answer',
			text: 'Ship it',
			option: 1
		} as const;
		expect(await page.send(tap)).toEqual({ id, status: 'refused' });
		expect(await page.openAsks()).toMatchObject({ value: { total: 1 } });
	} finally {
		tracker.close();
	}
});

test('the Mac answers the exact item only, and a Chief of Staff message reads no items', async () => {
	const tracker = liveTracker();
	try {
		await askedAgent(tracker);
		const write = createHomeChatWriter(tracker.fetcher);
		const answer = {
			id: crypto.randomUUID(),
			agentId: 'Synthetic agent',
			kind: 'answer',
			question: 'Ship the synthetic release?',
			text: 'Ship it',
			option: 1
		};
		for (const itemId of ['asked', 'nothere', '../status'])
			expect(await write({ ...answer, itemId }, 'web')).toMatchObject({ status: 'refused' });
		expect(tracker.items.get('asked1')).toMatchObject({ needs_daniel: true, answer: null });
		tracker.asked.length = 0;
		const chief = {
			agentId: 'cos',
			itemId: 'cos',
			kind: 'message',
			question: null,
			option: undefined
		};
		await write({ ...answer, ...chief, text: 'Synthetic message' }, 'web');
		expect(tracker.asked).toEqual(['/messages']);
	} finally {
		tracker.close();
	}
});

test('an explicitly owned task can be completed from a linked board and undone', async () => {
	const tracker = liveTracker();
	try {
		const itemId = 'owned1';
		tracker.store.appendLocal({
			itemId,
			fields: artwork
		});
		const page = linkedPage(tracker.fetcher);
		const board = await page.tasksBoard();
		if (board.state !== 'ready') throw new Error(board.state);
		const card = board.value.columns
			.flatMap((col) => col.cards)
			.find((entry) => entry.row.itemId === itemId);
		if (!card) throw new Error('owned task missing from board');
		const task = boardCardToDuetTask({ ...card, column: 'todo' }, Date.now(), {});
		const done = chatInput.parse(buildDoneMessage(task));
		const snapshot = {
			liveOverview: { projects: [], board: { cards: [card] } }
		} as unknown as Parameters<typeof showsHomeChatTarget>[0];
		expect(showsHomeChatTarget(snapshot, done)).toBe(true);
		expect(showsHomeChatTarget(snapshot, { ...done, itemId: 'other1' })).toBe(false);
		expect(
			showsHomeChatTarget(snapshot, { ...done, taskVersion: '2020-01-01T00:00:00.000Z' })
		).toBe(false);
		expect(await page.send(done)).toMatchObject({ id: done.id, status: 'sent' });
		expect(tracker.items.get(itemId)?.status).toBe('done');
		const undo = chatInput.parse(buildUndoMessage(itemId, card.row.updatedAt, done.id));
		expect(await page.send({ ...undo, undoOf: crypto.randomUUID() })).toMatchObject({
			status: 'refused'
		});
		expect(await page.send(undo)).toMatchObject({ id: undo.id, status: 'sent' });
		expect(tracker.items.get(itemId)?.status).toBe('open');
		expect(await page.send({ ...undo, id: crypto.randomUUID() })).not.toMatchObject({
			status: 'sent'
		});
	} finally {
		tracker.close();
	}
});

test('the linked board creates once in an explicit work project without sending chat', async () => {
	const tracker = liveTracker();
	try {
		tracker.store.appendLocal({ itemId: 'owned1', fields: artwork });
		const page = linkedPage(tracker.fetcher);
		const input = createWorkTask();
		for (const bad of [
			{ itemId: 'new:personal' },
			{ project: undefined },
			{ project: 'family' },
			{ project: 'No project' },
			{ project: ' harness' },
			{ agentId: 'other' },
			{ text: 'two\nlines' },
			{ taskVersion: new Date().toISOString() },
			{ kind: 'message', itemId: 'cos' }
		])
			expect(chatInput.safeParse({ ...input, ...bad }).success).toBe(false);
		const message = chatInput.parse(input);
		expect(await page.send(message)).toMatchObject({ status: 'refused' });
		await page.tasksBoard();
		const sent = { id: input.id, status: 'sent' };
		expect(await Promise.all([page.send(message), page.send(message)])).toEqual([sent, sent]);
		expect(await page.send(message)).toEqual(sent);
		expect(await page.send({ ...message, text: 'Changed request' })).toMatchObject({
			status: 'refused'
		});
		expect(await page.send({ ...message, id: crypto.randomUUID() })).toMatchObject({
			status: 'refused'
		});
		expect(tracker.asked).not.toContain('/messages');
		const { items } = await readTrackerSources(tracker.fetcher, true);
		expect(items).toHaveLength(2);
		expect(items.find((item) => item.title === input.text)).toMatchObject({
			...artwork,
			title: input.text,
			project: input.project
		});
	} finally {
		tracker.close();
	}
});
