import type {
	HomeAgent,
	HomeChatInput,
	HomeOpenAsk,
	OwnerHomeSnapshot
} from '../../packages/reports/src/lib/projects-sessions/hub-home/hubHome.types';
import { test, vi } from 'vitest';
import { deliverHomeChat } from '../../packages/desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/homeTrackerChat';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const unitId =
	'desktop.module.development-tooling-desktop-initialization-tracker-overview-publisher-home-tracker-chat';
const requestId = '00000000-0000-4000-8000-000000000001';
const since = '2026-11-29T00:00:00.000Z';

/** A live synthetic agent named harness, on one item. Every field the type requires is set. */
function agent(itemId: string): HomeAgent {
	return {
		id: 'harness',
		name: 'Harness',
		state: 'working',
		sessions: 1,
		tasks: [],
		subAgents: { sessions: 0, tasks: [] },
		itemId,
		task: 'Synthetic task',
		machine: null,
		model: null,
		since,
		question: null,
		messages: []
	};
}

function home(agents: HomeAgent[], openAsks: HomeOpenAsk[] = []) {
	return { agents, openAsks, reminders: [] } satisfies Pick<
		OwnerHomeSnapshot,
		'agents' | 'openAsks' | 'reminders'
	>;
}

function mockFetch(run: (...args: Parameters<typeof fetch>) => ReturnType<typeof fetch>) {
	return Object.assign(vi.fn(run), { preconnect() {} });
}

/** A fetch stub that answers every call with one bare status. */
function replying(status: number) {
	return mockFetch(async () => new Response(null, { status }));
}

const note: HomeChatInput = {
	id: requestId,
	agentId: 'harness',
	itemId: 'abc123',
	kind: 'note',
	question: null,
	text: 'Looks good'
};

const ask: HomeOpenAsk = {
	itemId: 'abc123',
	agentId: 'harness',
	agentName: 'Harness',
	title: 'Release plan',
	question: 'Ship it?',
	options: [],
	since
};

test("Sends a note to the agent's current item", async () => {
	const fetcher = replying(200);
	const snapshot = home([agent('abc123')]);
	const result = await deliverHomeChat(note, snapshot, fetcher);
	expect(result).toEqual({ id: requestId, status: 'sent' });
	const [url, init] = fetcher.mock.calls[0];
	expect(String(url)).toBe('http://127.0.0.1:7701/items/abc123/note');
	expect(init?.method).toBe('POST');
	expect(JSON.parse(String(init?.body))).toEqual({ text: 'Hub message: Looks good' });
	recordExampleCases(
		{
			unitId,
			symbol: 'deliverHomeChat',
			state: 'sends-a-note-to-the-agents-current-item',
			evidence: 'examples-cases',
			file: 'sends-a-note-to-the-agents-current-item.json'
		},
		[{ name: 'note on the agent item', input: { input: note, home: snapshot }, output: result }]
	);
});

test('Refuses a note for an item the agent is not on', async () => {
	const fetcher = replying(200);
	const snapshot = home([agent('other1')]);
	const result = await deliverHomeChat(note, snapshot, fetcher);
	expect(result).toEqual({ id: requestId, status: 'refused' });
	expect(fetcher).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId,
			symbol: 'deliverHomeChat',
			state: 'refuses-a-note-for-an-item-the-agent-is-not-on',
			evidence: 'examples-cases',
			file: 'refuses-a-note-for-an-item-the-agent-is-not-on.json'
		},
		[{ name: 'note on another item', input: { input: note, home: snapshot }, output: result }]
	);
});

test('Answers an open ask as Daniel', async () => {
	const answer: HomeChatInput = { ...note, kind: 'answer', question: 'Ship it?', text: 'Yes' };
	const fetcher = replying(200);
	const snapshot = home([], [ask]);
	const result = await deliverHomeChat(answer, snapshot, fetcher);
	expect(result).toEqual({ id: requestId, status: 'sent' });
	const [url, init] = fetcher.mock.calls[0];
	expect(String(url)).toBe('http://127.0.0.1:7701/items/abc123/answer');
	expect(JSON.parse(String(init?.body))).toEqual({ answer: 'Yes', by: 'Daniel via Hub' });
	recordExampleCases(
		{
			unitId,
			symbol: 'deliverHomeChat',
			state: 'answers-an-open-ask-as-daniel',
			evidence: 'examples-cases',
			file: 'answers-an-open-ask-as-daniel.json'
		},
		[{ name: 'answer to open ask', input: { input: answer, home: snapshot }, output: result }]
	);
});

test('Maps server and client failures', async () => {
	const snapshot = home([agent('abc123')]);
	const serverError = await deliverHomeChat(note, snapshot, replying(503));
	const clientError = await deliverHomeChat(note, snapshot, replying(404));
	const networkError = await deliverHomeChat(
		note,
		snapshot,
		mockFetch(async () => {
			throw new Error('offline');
		})
	);
	expect(serverError).toEqual({ id: requestId, status: 'unconfirmed' });
	expect(clientError).toEqual({ id: requestId, status: 'refused' });
	expect(networkError).toEqual({ id: requestId, status: 'unconfirmed' });
	recordExampleCases(
		{
			unitId,
			symbol: 'deliverHomeChat',
			state: 'maps-server-and-client-failures',
			evidence: 'examples-cases',
			file: 'maps-server-and-client-failures.json'
		},
		[
			{ name: 'server error 503', input: { input: note, reply: 503 }, output: serverError },
			{ name: 'client error 404', input: { input: note, reply: 404 }, output: clientError },
			{ name: 'network failure', input: { input: note, reply: 'throws' }, output: networkError }
		]
	);
});
