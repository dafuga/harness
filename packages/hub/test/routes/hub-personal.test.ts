import { afterEach, describe, expect, test, vi } from 'vitest';
import { PersonalMockStore } from '../../src/lib/projects-sessions/personalMockStore';
import { personalDraftId } from '../../src/lib/projects-sessions/personalMockFixtures';
import {
	personalStoreFor,
	servePersonal,
	type PersonalApiDeps
} from '../../src/routes/api/hub-personal/personalApiHandlers';

const ownerId = 'owner-actor';
const camille = personalDraftId(1);
const garage = personalDraftId(2);

function sessionFor(actorId: string, resource = 'projects') {
	return { actor: { id: actorId }, resource };
}

function depsWith(session: unknown, store: PersonalMockStore | null = new PersonalMockStore()) {
	const sessions = { resolve: async () => session } as unknown as PersonalApiDeps['sessions'];
	return { ownerId, sessions, store } satisfies PersonalApiDeps;
}

function post(body: unknown) {
	return new Request('https://hub.test/api/hub-personal', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(body)
	});
}

const get = () => new Request('https://hub.test/api/hub-personal');

afterEach(() => {
	vi.restoreAllMocks();
});

describe('servePersonal access', () => {
	test('returns 401 for GET and POST when signed out', async () => {
		const deps = depsWith(null);
		expect((await servePersonal(get(), deps)).status).toBe(401);
		expect(
			(await servePersonal(post({ action: 'set-scope', scope: 'personal' }), deps)).status
		).toBe(401);
	});

	test('returns 403 for a non-owner actor and leaks no personal items', async () => {
		const response = await servePersonal(get(), depsWith(sessionFor('someone-else')));
		expect(response.status).toBe(403);
		expect(await response.text()).not.toContain('Dad');
	});

	test('returns 403 when the session is not for the projects resource', async () => {
		const response = await servePersonal(get(), depsWith(sessionFor(ownerId, 'other')));
		expect(response.status).toBe(403);
	});
});

describe('servePersonal scope and state in mock mode', () => {
	test('GET returns mock: true with the full deterministic state', async () => {
		const response = await servePersonal(get(), depsWith(sessionFor(ownerId)));
		expect(response.status).toBe(200);
		const body = (await response.json()) as Record<string, unknown>;
		expect(body).toMatchObject({ mock: true, scope: 'both' });
		for (const key of ['agents', 'drafts', 'replyTasks', 'reminders', 'calendarItems']) {
			expect(Array.isArray(body[key])).toBe(true);
		}
	});

	test('set-scope persists across GET and rejects an invalid scope with 400', async () => {
		const deps = depsWith(sessionFor(ownerId));
		const set = await servePersonal(post({ action: 'set-scope', scope: 'personal' }), deps);
		expect(await set.json()).toEqual({ scope: 'personal' });
		const body = (await (await servePersonal(get(), deps)).json()) as { scope: string };
		expect(body.scope).toBe('personal');
		const invalid = await servePersonal(post({ action: 'set-scope', scope: 'family' }), deps);
		expect(invalid.status).toBe(400);
	});

	test('create-agent, add-tool, add-channel and remove-channel return updated state', async () => {
		const deps = depsWith(sessionFor(ownerId));
		const created = await servePersonal(
			post({ action: 'create-agent', name: 'Harbor Kids', scope: 'personal' }),
			deps
		);
		expect(created.status).toBe(200);
		const agents = ((await created.json()) as { agents: { name: string; id: string }[] }).agents;
		const id = agents.find((agent) => agent.name === 'Harbor Kids')?.id ?? '';
		expect(id).not.toBe('');
		await servePersonal(post({ action: 'add-tool', agentId: id, tool: 'Calendar' }), deps);
		await servePersonal(post({ action: 'add-channel', agentId: id, channel: 'Gmail' }), deps);
		const removed = await servePersonal(
			post({ action: 'remove-channel', agentId: id, channel: 'Gmail' }),
			deps
		);
		const after = (await removed.json()) as {
			agents: { id: string; tools: string[]; channels: string[] }[];
		};
		const agent = after.agents.find((candidate) => candidate.id === id);
		expect(agent?.tools).toEqual(['Calendar']);
		expect(agent?.channels).toEqual([]);
	});
});

describe('servePersonal drafts and agents in mock mode', () => {
	test('chat-message creates a draft Send card and draft-edit, draft-send and draft-discard use the revision', async () => {
		const deps = depsWith(sessionFor(ownerId));
		const chat = await servePersonal(
			post({ action: 'chat-message', agentId: 'dad', text: 'Nf3' }),
			deps
		);
		expect(chat.status).toBe(200);
		const edit = await servePersonal(
			post({ action: 'draft-edit', id: camille, revision: 1, body: 'Edited' }),
			deps
		);
		expect(edit.status).toBe(200);
		const stale = await servePersonal(
			post({ action: 'draft-send', id: camille, revision: 1 }),
			deps
		);
		expect(stale.status).toBe(409);
		const sent = await servePersonal(
			post({ action: 'draft-send', id: camille, revision: 2 }),
			deps
		);
		expect(sent.status).toBe(200);
		const discard = await servePersonal(
			post({ action: 'draft-discard', id: garage, revision: 1 }),
			deps
		);
		expect(discard.status).toBe(200);
	});
});

describe('servePersonal guards in mock mode', () => {
	test('unknown ids return 404 and malformed bodies return 400', async () => {
		const deps = depsWith(sessionFor(ownerId));
		const unknown = await servePersonal(
			post({ action: 'draft-send', id: '00000000-0000-4000-8000-000000000099', revision: 1 }),
			deps
		);
		expect(unknown.status).toBe(404);
		const malformed = await servePersonal(
			new Request('https://hub.test/api/hub-personal', { method: 'POST', body: '{' }),
			deps
		);
		expect(malformed.status).toBe(400);
		const extra = await servePersonal(post({ action: 'set-scope', scope: 'both', extra: 1 }), deps);
		expect(extra.status).toBe(400);
	});

	test('returns 503 when mock mode is not enabled', async () => {
		const response = await servePersonal(get(), depsWith(sessionFor(ownerId), null));
		expect(response.status).toBe(503);
	});

	test('serves every action with zero fetch calls', async () => {
		const fetchSpy = vi.spyOn(globalThis, 'fetch');
		const deps = depsWith(sessionFor(ownerId));
		await servePersonal(get(), deps);
		await servePersonal(post({ action: 'draft-edit', id: camille, revision: 1, body: 'Hi' }), deps);
		await servePersonal(post({ action: 'draft-send', id: camille, revision: 2 }), deps);
		expect(fetchSpy).not.toHaveBeenCalled();
	});
});

describe('personalStoreFor', () => {
	test('is null unless HARNESS_PERSONAL_MOCK=1 on a local host', () => {
		expect(personalStoreFor({}, '127.0.0.1')).toBeNull();
		expect(personalStoreFor({ HARNESS_PERSONAL_MOCK: '1' }, '127.0.0.1')).not.toBeNull();
	});

	test('is null for a production environment or a non-local host, without throwing', () => {
		expect(
			personalStoreFor({ HARNESS_PERSONAL_MOCK: '1', NODE_ENV: 'production' }, '127.0.0.1')
		).toBeNull();
		expect(
			personalStoreFor({ HARNESS_PERSONAL_MOCK: '1', HARNESS_HUB_ENV: 'production' }, '127.0.0.1')
		).toBeNull();
		expect(personalStoreFor({ HARNESS_PERSONAL_MOCK: '1' }, 'hub.example.com')).toBeNull();
	});
});
