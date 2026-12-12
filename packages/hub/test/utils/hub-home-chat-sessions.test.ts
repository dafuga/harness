import { mergeHomeSnapshots } from '../../../reports/src/components/projects-sessions/hub-home/hubHomeMerge';
import { hubHomeReads } from '../../src/components/projects-sessions/hubHomeReads';
import { LinkedHomeService } from '../../src/services/networking-security/LinkedHomeService';
import type { BrowserComputerService } from '../../src/services/networking-security/BrowserComputerService';
import type { BrowserApi } from '../../src/utils/browserApi';
import { expect, test, vi } from 'vitest';
import { createHomeChatWriter } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeChatWriter';
import { composedMessage } from '../../../reports/src/components/projects-sessions/hub-home/hubHomeMessages';
import { listedHomeSnapshot } from '../../../reports/src/lib/projects-sessions/hub-home/homeDirectAgents';
import {
	buildHomeSnapshot,
	noProviders
} from '../../../reports/src/lib/projects-sessions/hub-home/homeTrackerProjection';
import { readTrackerSources } from '../../../reports/src/lib/projects-sessions/project-overview/projectOverviewTracker';
import { chatInput, parseHomePayload } from '../../src/routes/api/hub-home/homePayload';
import { showsHomeChatTarget } from '../../src/services/networking-security/linkedHomeChat';
import {
	formatHubMessageNote,
	formatHubDeliveredNote,
	formatHubReplyNote,
	hubMessageId
} from '../../../../src/utils/projects-sessions/hubSessionMessages';

const session = {
	id: '1a2b3c4d-3672-47a5-9091-cbe673325f27',
	item_id: 'model12345',
	role: 'chat',
	model: 'gemini-neon',
	node: 'fake-mac',
	state: 'active',
	conversation_id: 'private-fixture'
};
const message = {
	id: '11111111-1234-4123-8123-123456789012',
	agentId: 'chat-' + session.id,
	itemId: session.item_id,
	chatSessionId: session.id,
	kind: 'message' as const,
	question: null,
	text: 'Hello'
};
const target = { kind: 'chat' as const, sessionId: session.id };
const at = '2026-12-12T00:00:00.000Z';

function fixture(role = 'chat') {
	const row = { ...session, role };
	const notes_log: { at: string; text: string }[] = [];
	const item = {
		id: row.item_id,
		title: 'Model chat',
		agent: role,
		kind: 'plan',
		status: 'open',
		updated_at: at,
		notes_log,
		sensitive: false
	};
	const posts: unknown[] = [];
	const fetcher = (async (url: string, init: RequestInit) => {
		const path = new URL(url).pathname;
		if (path === '/items') return Response.json([item]);
		if (path === '/chat-sessions') return Response.json([row]);
		if (path !== '/messages') return Response.json([]);
		const body = JSON.parse(String(init.body));
		posts.push({ url, body, redirect: init.redirect, credentials: init.credentials });
		const id = hubMessageId(item.id, body.id)!;
		notes_log.push({ at, text: formatHubMessageNote(id, body.target, body.text) });
		return Response.json({ id, item: item.id, status: 'stored' }, { status: 201 });
	}) as unknown as typeof fetch;
	async function snapshot() {
		const sources = await readTrackerSources(fetcher, 'linked');
		return listedHomeSnapshot(
			parseHomePayload(buildHomeSnapshot(sources, noProviders, Date.parse(at)))
		);
	}
	return { row, item, posts, fetcher, snapshot, write: createHomeChatWriter(fetcher) };
}

test.each(['chat', 'cos'])(
	'MOCK %s carries an exact thread from Home through Tracker and back',
	async (role) => {
		const { snapshot, write, posts, item } = fixture(role);
		const home = await snapshot();
		const agent = home.agents.find((entry) => entry.chatSessionId === session.id);
		expect(agent).toMatchObject({
			model: session.model,
			id: role === 'cos' ? 'cos' : message.agentId
		});
		expect(JSON.stringify(home)).not.toContain(session.conversation_id);
		const input = chatInput.parse(composedMessage(agent!, 'Hello'));
		expect(input).toMatchObject({ chatSessionId: session.id, itemId: item.id, kind: 'message' });
		expect(showsHomeChatTarget(home, input)).toBe(true);
		expect(showsHomeChatTarget({ ...home, agents: [] }, input)).toBe(false);
		const id = hubMessageId(item.id, input.id)!;
		expect(await write(input)).toEqual({ id: input.id, status: 'sent', messageId: id });
		expect(posts).toEqual([
			{
				url: 'http://127.0.0.1:7701/messages',
				body: { id: input.id, target, text: 'Hello' },
				redirect: 'error',
				credentials: 'omit'
			}
		]);
		const thread = async () =>
			(await snapshot()).agents.find((entry) => entry.id === agent!.id)!.messages;
		expect(await thread()).toMatchObject([{ messageId: id, status: 'stored' }]);
		item.notes_log.push({ at, text: formatHubDeliveredNote(id, 'model') });
		expect(await thread()).toMatchObject([{ status: 'working' }]);
		item.notes_log.push({ at, text: formatHubReplyNote(id, 'Hi') });
		expect(await thread()).toMatchObject([{ status: 'replied' }, { replyTo: id, text: 'Hi' }]);
	}
);

test('rejects mixed targets and refuses a stale or hidden chat without a POST', async () => {
	expect(chatInput.safeParse(message).success).toBe(true);
	for (const patch of [
		{ runId: 'mac#2' },
		{ agentId: 'wrong' },
		{ kind: 'note' },
		{ chatSessionId: 'bad' },
		{ extra: true }
	])
		expect(chatInput.safeParse({ ...message, ...patch }).success).toBe(false);
	const { write, row, item, posts, snapshot } = fixture();
	const wrong = { ...message, itemId: 'other12345' };
	expect(showsHomeChatTarget(await snapshot(), wrong)).toBe(false);
	expect(await write(wrong)).toMatchObject({ status: 'refused' });
	item.sensitive = true;
	expect(await write(message)).toMatchObject({ status: 'refused' });
	item.sensitive = false;
	row.state = 'stopped';
	expect(await write(message)).toMatchObject({ status: 'refused' });
	expect(posts).toEqual([]);
});

test('MOCK only a linked read can carry chat sessions, never the hosted queue', async () => {
	const { fetcher, snapshot, write } = fixture();
	expect((await readTrackerSources(fetcher, true)).chatSessions).toBeUndefined();
	const send = vi.fn(async () => ({ status: 'queued' }));
	const api = {
		send,
		get: async () => ({ computers: [{ hostId: 'a'.repeat(64), name: 'Mac', online: true }] })
	} as unknown as BrowserApi;
	const reads = hubHomeReads({
		api,
		actor: () => 'owner',
		home: vi.fn(),
		refresh: vi.fn(),
		linked: vi.fn()
	});
	const linked = new LinkedHomeService(
		api,
		'owner',
		() => ({ home: snapshot, chat: write, close: vi.fn() }) as unknown as BrowserComputerService
	);
	try {
		expect(await reads.send(message)).toEqual({ id: message.id, status: 'refused' });
		expect(send).not.toHaveBeenCalled();
		expect(await linked.read()).toMatchObject({ answered: 1 });
		expect(await linked.chat(message)).toMatchObject({
			status: 'sent',
			messageId: 'model12345-11111111'
		});
		const result = await linked.read();
		expect(
			result.snapshot?.agents.find((agent) => agent.id === message.agentId)?.messages
		).toMatchObject([{ text: 'Hello', status: 'stored' }]);
	} finally {
		reads.close();
		linked.close();
	}
});

test('model prompts and replies never become published milestones', async () => {
	const { write, fetcher, item } = fixture();
	await write(message);
	item.notes_log.push({
		at: '2026-12-12T00:01:00.000Z',
		text: formatHubReplyNote('model12345-11111111', 'Private reply')
	});
	const stored = buildHomeSnapshot(
		await readTrackerSources(fetcher, true),
		noProviders,
		Date.parse(at)
	);
	expect(JSON.stringify(stored)).not.toMatch(/Private reply|Hello|11111111/);
});

test('a busier legacy Chief row cannot hide the linked session', async () => {
	const { snapshot } = fixture('cos');
	const home = await snapshot();
	const chief = home.agents[0];
	const legacy = { ...chief, chatSessionId: undefined, state: 'working' as const, messages: [] };
	const other = { ...home, agents: [legacy] };
	for (const pair of [
		[home, other],
		[other, home]
	])
		expect(mergeHomeSnapshots(pair)?.agents[0].chatSessionId).toBe(session.id);
});
