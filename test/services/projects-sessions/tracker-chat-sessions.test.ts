import { DatabaseSync } from 'node:sqlite';
import { afterEach, expect, test } from 'vitest';
import type {
	ModelChatDelta,
	ModelChatSessionAdapter,
	ModelChatStatus
} from '../../../src/adapters/agents-providers/AgyChatSessionAdapter.types';
import { TrackerChatSessionRepository } from '../../../src/repositories/projects-sessions/TrackerChatSessionRepository';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerLocalApiService } from '../../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { trackerHubChatDelivery } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHubChatMessages';
import { hubSessionMessages } from '../../../src/utils/projects-sessions/hubSessionMessages';

const baseNow = Date.parse('2026-12-19T22:00:00.000Z');
const openDatabases: DatabaseSync[] = [];
afterEach(() => {
	while (openDatabases.length) openDatabases.pop()?.close();
});

type TurnHandler = (text: string, emit: (delta: ModelChatDelta) => void) => Promise<string>;

class FakeChatAdapter implements ModelChatSessionAdapter {
	status: ModelChatStatus = 'idle';
	conversationId: string | undefined;
	stopped = false;
	private readonly listeners = new Set<(delta: ModelChatDelta) => void>();

	constructor(
		conversationId: string,
		private readonly handler: TurnHandler
	) {
		this.conversationId = conversationId;
	}

	async sendTurn(text: string): Promise<string> {
		this.status = 'responding';
		try {
			return await this.handler(text, (delta) => {
				if (delta.type === 'tool') this.status = delta.active ? 'tool' : 'responding';
				for (const listener of this.listeners) listener(delta);
			});
		} finally {
			if (!this.stopped) this.status = 'idle';
		}
	}

	onDelta(listener: (delta: ModelChatDelta) => void) {
		this.listeners.add(listener);
		return () => void this.listeners.delete(listener);
	}

	stop() {
		this.stopped = true;
		this.status = 'stopped';
		this.listeners.clear();
	}
}

function fixture(respond: TurnHandler = async (text) => `Echo: ${text}`) {
	const database = new DatabaseSync(':memory:');
	openDatabases.push(database);
	let clock = baseNow;
	const now = () => (clock += 1000);
	const store = new TrackerPersistenceService(database, 'dcnuc3', { now });
	const items = new TrackerItemReadRepository(database, now);
	const repo = new TrackerChatSessionRepository(database);
	const adapters: FakeChatAdapter[] = [];
	const delivery = trackerHubChatDelivery({
		store,
		now,
		createAdapter: (session) => {
			const adapter = new FakeChatAdapter(session.conversation_id ?? `conv-${session.id}`, respond);
			adapters.push(adapter);
			return adapter;
		}
	});
	const api = new TrackerLocalApiService(store, items, {
		now,
		stopChatSession: (id) => delivery.stop(id)
	});
	return { items, repo, delivery, api, adapters };
}

async function req(api: TrackerLocalApiService, method: string, path: string, body?: object) {
	const response = await api.handle(
		new Request(`http://127.0.0.1${path}`, {
			method,
			headers: { 'content-type': 'application/json' },
			...(body ? { body: JSON.stringify(body) } : {})
		})
	);
	return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

test('creates, lists, delivers, auto-replies, and tracks tool state for a chat session', async () => {
	const states: string[] = [];
	const env = fixture(async (text, emit) => {
		states.push(env.repo.get('chat-1')?.state ?? 'missing');
		emit({ type: 'tool', name: 'search', active: true });
		states.push(env.repo.get('chat-1')?.state ?? 'missing');
		return `Handled: ${text}`;
	});
	const created = await req(env.api, 'POST', '/chat-sessions', {
		id: 'chat-1',
		provider: 'agy',
		model: 'gemini-4-neon',
		effort: 'medium',
		project: 'harness'
	});
	expect(created.status).toBe(201);
	expect((await req(env.api, 'GET', '/chat-sessions?role=chat&project=harness')).body).toHaveLength(
		1
	);
	const payload = {
		id: '11111111-1111-4111-8111-111111111111',
		target: { kind: 'chat', sessionId: 'chat-1' },
		text: 'Summarize open PRs'
	};
	expect((await req(env.api, 'POST', '/messages', payload)).status).toBe(201);
	expect((await req(env.api, 'POST', '/messages', payload)).status).toBe(200);
	await env.delivery.deliver();
	expect(states).toEqual(['responding', 'tool']);
	expect(env.repo.get('chat-1')).toMatchObject({ state: 'idle', conversation_id: 'conv-chat-1' });
	const [msg] = hubSessionMessages(env.items.getStored(String(created.body.item_id)).notes_log);
	expect(msg).toMatchObject({
		status: 'acknowledged',
		session: 'chat:chat-1',
		target: { kind: 'chat', sessionId: 'chat-1' },
		replies: [{ text: 'Handled: Summarize open PRs' }]
	});
});

test('stops a chat session and refuses subsequent messages', async () => {
	const env = fixture();
	await req(env.api, 'POST', '/chat-sessions', { id: 'chat-2', provider: 'agy', model: 'neon' });
	await req(env.api, 'POST', '/messages', {
		id: '22222222-2222-4222-8222-222222222222',
		target: { kind: 'chat', sessionId: 'chat-2' },
		text: 'First turn'
	});
	await env.delivery.deliver();
	const stopped = await req(env.api, 'POST', '/chat-sessions/chat-2/stop');
	expect(stopped.status).toBe(200);
	expect(stopped.body.state).toBe('stopped');
	expect(env.adapters[0]?.stopped).toBe(true);
	const afterStop = await req(env.api, 'POST', '/messages', {
		id: '22222223-2222-4222-8222-222222222223',
		target: { kind: 'chat', sessionId: 'chat-2' },
		text: 'Still there?'
	});
	expect(afterStop.status).toBe(409);
	expect(afterStop.body.status).toBe('refused');
});

test('records refusal receipt when adapter fails and skips remote-node sessions', async () => {
	const env = fixture(async () => {
		throw new Error('provider rate limit');
	});
	const local = await req(env.api, 'POST', '/chat-sessions', {
		id: 'chat-err',
		provider: 'claude',
		model: 'claude-sonnet-4-6'
	});
	const remote = await req(env.api, 'POST', '/chat-sessions', {
		id: 'chat-remote',
		provider: 'agy',
		model: 'gemini-4-neon',
		node: 'daniel-primary-mbp'
	});
	await req(env.api, 'POST', '/messages', {
		id: '33333333-3333-4333-8333-333333333333',
		target: { kind: 'chat', sessionId: 'chat-err' },
		text: 'Trigger error'
	});
	await req(env.api, 'POST', '/messages', {
		id: '44444444-4444-4444-8444-444444444444',
		target: { kind: 'chat', sessionId: 'chat-remote' },
		text: 'For Mac'
	});
	await env.delivery.deliver();
	const localMsg = hubSessionMessages(env.items.getStored(String(local.body.item_id)).notes_log)[0];
	expect(localMsg).toMatchObject({
		status: 'refused',
		reason: 'chat session chat-err: provider rate limit'
	});
	const remoteMsg = hubSessionMessages(
		env.items.getStored(String(remote.body.item_id)).notes_log
	)[0];
	expect(remoteMsg?.status).toBe('stored');
});

test('routes target: "cos" to an active cos chat_session on the owning node', async () => {
	const env = fixture(async (text) => `CoS reply: ${text}`);
	const cos = await req(env.api, 'POST', '/chat-sessions', {
		id: 'cos-live',
		role: 'cos',
		provider: 'agy',
		model: 'gemini-4-neon',
		effort: 'high'
	});
	expect(cos.status).toBe(201);
	const sent = await req(env.api, 'POST', '/messages', {
		id: '55555555-5555-4555-8555-555555555555',
		target: 'cos',
		text: 'Status check'
	});
	expect(sent.status).toBe(201);
	await env.delivery.deliver();
	const [msg] = hubSessionMessages(env.items.getStored(String(sent.body.item)).notes_log);
	expect(msg).toMatchObject({
		status: 'acknowledged',
		session: 'chat:cos-live',
		replies: [{ text: 'CoS reply: Status check' }]
	});
});
