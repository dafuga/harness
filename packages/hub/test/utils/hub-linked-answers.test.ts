import { expect, test } from 'vitest';
import { createHomeChatWriter } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeChatWriter';
import { createHomeReads } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeReads';
import { chatInput } from '../../src/routes/api/hub-home/homePayload';
import { LinkedReadsService } from '../../src/services/networking-security/LinkedReadsService';
import type { BrowserComputerService } from '../../src/services/networking-security/BrowserComputerService';
import type { BrowserApi } from '../../src/utils/browserApi';
import { askedAgent, liveTracker, options } from '../support/liveTracker';

/** The page's client and the Mac's own handlers, with JSON between them as on the wire. */
function linkedPage(fetcher: typeof fetch) {
	const reads = createHomeReads(fetcher);
	const write = createHomeChatWriter(fetcher);
	const wire = (value: unknown) => JSON.parse(JSON.stringify(value));
	const link = {
		request: async (_host: string, method: keyof typeof reads, input: Record<string, unknown>) =>
			wire(await reads[method](wire(input))),
		chat: async (message: object) => wire(await write(wire(message), 'web')),
		close: () => undefined
	} as unknown as BrowserComputerService;
	const api = {
		get: async () => ({ computers: [{ hostId: 'a'.repeat(64), name: 'Mac', online: true }] })
	} as unknown as BrowserApi;
	return new LinkedReadsService(api, 'actor', () => link);
}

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
