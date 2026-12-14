import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import {
	buildHomeSnapshot,
	noProviders
} from '../../../reports/src/lib/projects-sessions/hub-home/homeTrackerProjection';
import { readTrackerSources } from '../../../reports/src/lib/projects-sessions/project-overview/projectOverviewTracker';
import { deliverHomeChat } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/homeTrackerChat';
import { TrackerItemReadRepository } from '../../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerRunReadRepository } from '../../../../src/repositories/projects-sessions/TrackerRunReadRepository';
import { TrackerLocalApiService } from '../../../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerPersistenceService } from '../../../../src/services/projects-sessions/TrackerPersistenceService';
import { listHomeAgents } from '../../../reports/src/lib/projects-sessions/hub-home/homeDirectAgents';
import { createHomeChatWriter } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeChatWriter';
import { createHomeReads } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeReads';
import { chatInput, parseHomePayload } from '../../src/routes/api/hub-home/homePayload';
import { LinkedReadsService } from '../../src/services/networking-security/LinkedReadsService';
import type { BrowserComputerService } from '../../src/services/networking-security/BrowserComputerService';
import type { BrowserApi } from '../../src/utils/browserApi';

const now = Date.UTC(2026, 10, 25, 12);
const options = [
	{ label: 'Ship it', effect: 'Merges the change.', recommended: true },
	{ label: 'Wait', effect: 'Holds until tomorrow.' }
];

/** A real Tracker API on an in-memory store, reached through the same fixed loopback URLs. */
function liveTracker() {
	const database = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(database, 'fixture-hub', { now: () => now });
	const items = new TrackerItemReadRepository(database);
	const api = new TrackerLocalApiService(store, items, {
		now: () => now,
		runs: new TrackerRunReadRepository(database, store.node)
	});
	const asked: string[] = [];
	const fetcher = (async (input: string | URL, init?: RequestInit) => {
		const { pathname, search } = new URL(String(input));
		asked.push(pathname + search);
		// The in-memory API has no machine list; the overview only needs it to be an empty list.
		if (String(input).endsWith('/machines')) return Response.json([]);
		return api.handle(new Request(String(input), init));
	}) as typeof fetch;
	const post = (path: string, body: object) =>
		api.handle(
			new Request(`http://127.0.0.1:7701${path}`, { method: 'POST', body: JSON.stringify(body) })
		);
	return { store, fetcher, asked, post, items, close: () => database.close() };
}

async function askedAgent(tracker: ReturnType<typeof liveTracker>, confirm?: string) {
	tracker.store.appendLocal({
		itemId: 'asked1',
		fields: { title: 'Synthetic release', agent: 'Synthetic agent', status: 'open' }
	});
	const flag = await tracker.post('/items/asked1/flag', {
		question: 'Ship the synthetic release?',
		options,
		...(confirm && { confirm })
	});
	expect(flag.status).toBe(200);
	const sources = await readTrackerSources(tracker.fetcher, true);
	return buildHomeSnapshot(sources, noProviders, now);
}

test('a flag with options reaches the Hub, and a tap answers it on the Tracker by Daniel via Hub', async () => {
	const tracker = liveTracker();
	try {
		const home = await askedAgent(tracker);
		const parsed = parseHomePayload(JSON.parse(JSON.stringify(home)));
		// The asking project is not a user-controlled session, so it is an ask, not an agent.
		const listed = listHomeAgents(parsed.agents);
		expect(listed.agents).toEqual([]);
		const agent = listed.asks[0];
		expect(agent).toMatchObject({ question: 'Ship the synthetic release?', options });
		const tap = chatInput.parse({
			id: crypto.randomUUID(),
			agentId: agent.id,
			itemId: agent.itemId,
			kind: 'answer',
			question: agent.question,
			text: 'Ship it',
			option: 1
		});
		const receipt = await deliverHomeChat(tap, home, tracker.fetcher);
		expect(receipt.status).toBe('sent');
		const answered = tracker.items.get('asked1');
		expect(answered).toMatchObject({
			needs_daniel: false,
			answer: 'Ship it',
			answer_option: 1,
			answered_by: 'Daniel via Hub'
		});
		expect(answered?.answered_at).toBeTruthy();
	} finally {
		tracker.close();
	}
});

test('a deploy ask is refused until the tap is confirmed, then it is answered', async () => {
	const tracker = liveTracker();
	try {
		const home = await askedAgent(tracker, 'deploy');
		expect(listHomeAgents(home.agents).asks[0]).toMatchObject({ confirm: 'deploy' });
		const base = {
			id: crypto.randomUUID(),
			agentId: home.agents[0].id,
			itemId: 'asked1',
			kind: 'answer' as const,
			question: 'Ship the synthetic release?',
			text: 'Ship it',
			option: 1
		};
		expect((await deliverHomeChat(base, home, tracker.fetcher)).status).toBe('refused');
		expect(tracker.items.get('asked1')).toMatchObject({ needs_daniel: true, answer: null });
		const confirmed = { ...base, confirmed: true as const };
		expect((await deliverHomeChat(confirmed, home, tracker.fetcher)).status).toBe('sent');
		expect(tracker.items.get('asked1')).toMatchObject({ needs_daniel: false, answer_option: 1 });
	} finally {
		tracker.close();
	}
});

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
