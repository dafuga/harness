import { TrackerSyncAuthService } from '../../../src/services/networking-security/TrackerSyncAuthService';
import { TrackerHubSyncService } from '../../../src/services/projects-sessions/TrackerHubSyncService';
import { TrackerSpokeSyncService } from '../../../src/services/projects-sessions/TrackerSpokeSyncService';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, vi } from 'vitest';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerLocalApiService } from '../../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { hubSessionMessages } from '../../../src/utils/projects-sessions/hubSessionMessages';

export const config = {
	role: 'chat',
	provider: 'agy',
	model: 'fixture',
	effort: 'medium',
	project: 'sample'
};
export const id = 'ab123456-0000-4000-8000-000000000001';
const files: string[] = [];
const databases: DatabaseSync[] = [];
afterEach(() => {
	for (const db of databases.splice(0)) if (db.isOpen) db.close();
	for (const dir of files.splice(0)) rmSync(dir, { recursive: true, force: true });
});
function temporary() {
	const dir = mkdtempSync(join(tmpdir(), 'mock-chat-'));
	files.push(dir);
	return join(dir, 'fixture.sqlite');
}
function mockAdapter() {
	const sendTurn = vi.fn(async (text: string) => 'final ' + text);
	const stop = vi.fn();
	const chatAdapter = vi.fn(() => ({
		status: 'idle' as const,
		conversationId: 'fixture-id',
		sendTurn,
		stop,
		onDelta: () => () => {}
	}));
	return { chatAdapter, stop, sendTurn };
}
export function fixture(
	path = temporary(),
	node = 'mock',
	chatNodes?: () => typeof fleet,
	relayOnly = false
) {
	const db = new DatabaseSync(path);
	databases.push(db);
	let time = 1700000000000;
	const store = new TrackerPersistenceService(db, node, { now: () => time++ });
	const items = new TrackerItemReadRepository(db);
	const { chatAdapter, stop, sendTurn } = mockAdapter();
	const open = () =>
		new TrackerLocalApiService(store, items, {
			chatAdapter: relayOnly ? undefined : chatAdapter,
			chatNodes
		});
	let api: TrackerLocalApiService;
	async function call(route: string, body?: object) {
		api ??= open();
		const response = await api.handle(
			new Request(
				'http://localhost/' + route,
				body ? { method: 'POST', body: JSON.stringify(body) } : {}
			)
		);
		return { status: response.status, body: await response.json() };
	}
	const create = async () => (await call('chat-sessions', config)).body;
	const send = (sessionId: string, key = id) =>
		call('messages', { id: key, target: { kind: 'chat', sessionId }, text: 'hello' });
	const thread = (item: string) => hubSessionMessages(items.getStored(item).notes_log);
	const disabled = () => new TrackerLocalApiService(store, items);
	return {
		disabled,
		db,
		store,
		items,
		open,
		call,
		create,
		send,
		thread,
		stop,
		sendTurn,
		chatAdapter,
		path
	};
}

export const fleet: {
	node: string;
	online: boolean;
	providers: Partial<Record<'agy' | 'codex' | 'claude', string[]>>;
}[] = [
	{ node: 'primary', online: true, providers: { claude: ['other'] } },
	{ node: 'mb2', online: false, providers: { codex: ['other'] } },
	{ node: 'nuc', online: true, providers: { agy: ['fixture'] } }
];
export function replicate(from: ReturnType<typeof fixture>, to: ReturnType<typeof fixture>) {
	to.store.applyOps(from.store.opsSince(0, 100));
}

function connect(hub: ReturnType<typeof fixture>, spoke: ReturnType<typeof fixture>) {
	const secret = 'synthetic tracker hub key';
	const service = new TrackerHubSyncService({
		store: hub.store,
		auth: new TrackerSyncAuthService(secret)
	});
	return new TrackerSpokeSyncService({
		store: spoke.store,
		secret,
		pullWaitSeconds: 0,
		nodeScoped: true,
		transport: async ({ method, pathAndQuery, headers, body }) => {
			const response = await service.handle({
				method,
				pathAndQuery,
				headers: new Headers(headers),
				body: new Response(body).body
			});
			if (!response.ok) throw new Error('MOCK sync ' + response.status);
			return response.json();
		}
	});
}

export function chatLink() {
	const nodes = () => fleet;
	const hub = fixture(undefined, 'primary', nodes, true);
	const host = fixture(undefined, 'nuc', nodes);
	return { hub, host, link: connect(hub, host) };
}

export function onlineFleet() {
	const nodes = () => fleet.map((entry) => ({ ...entry, online: true }));
	const hub = fixture(undefined, 'primary', nodes);
	const relay = fixture(undefined, 'mb2', nodes);
	const host = fixture(undefined, 'nuc', nodes);
	host.open();
	relay.open();
	return { hub, relay, host };
}
