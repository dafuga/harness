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
afterEach(() => vi.restoreAllMocks());

describe('servePersonal access', () => {
	test('returns 401 signed out and 403 for non-owner or wrong resource without leaking', async () => {
		const deps = depsWith(null);
		expect((await servePersonal(get(), deps)).status).toBe(401);
		expect(
			(await servePersonal(post({ action: 'set-scope', scope: 'personal' }), deps)).status
		).toBe(401);
		const other = await servePersonal(get(), depsWith(sessionFor('someone-else')));
		expect(other.status).toBe(403);
		expect(await other.text()).not.toContain('Dad');
		expect((await servePersonal(get(), depsWith(sessionFor(ownerId, 'other')))).status).toBe(403);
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
		const call = (body: unknown) => servePersonal(post(body), deps);
		expect((await call({ action: 'chat-message', agentId: 'dad', text: 'Nf3' })).status).toBe(200);
		expect(
			(await call({ action: 'draft-edit', id: camille, revision: 1, body: 'Edited' })).status
		).toBe(200);
		expect((await call({ action: 'draft-send', id: camille, revision: 1 })).status).toBe(409);
		expect((await call({ action: 'draft-send', id: camille, revision: 2 })).status).toBe(200);
		expect((await call({ action: 'draft-discard', id: garage, revision: 1 })).status).toBe(200);
	});
});

describe('servePersonal guards in mock mode', () => {
	test('unknown ids return 404, malformed bodies return 400, and disabled mode returns 503', async () => {
		const deps = depsWith(sessionFor(ownerId));
		expect(
			(
				await servePersonal(
					post({ action: 'draft-send', id: '00000000-0000-4000-8000-000000000099', revision: 1 }),
					deps
				)
			).status
		).toBe(404);
		expect(
			(
				await servePersonal(
					new Request('https://hub.test/api/hub-personal', { method: 'POST', body: '{' }),
					deps
				)
			).status
		).toBe(400);
		expect(
			(await servePersonal(post({ action: 'set-scope', scope: 'both', extra: 1 }), deps)).status
		).toBe(400);
		expect((await servePersonal(get(), depsWith(sessionFor(ownerId), null))).status).toBe(503);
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
	test('enforces HARNESS_PERSONAL_MOCK=1 on local hosts only and never throws in production', () => {
		expect(personalStoreFor({}, '127.0.0.1')).toBeNull();
		expect(personalStoreFor({ HARNESS_PERSONAL_MOCK: '1' }, '127.0.0.1')).not.toBeNull();
		expect(
			personalStoreFor({ HARNESS_PERSONAL_MOCK: '1', NODE_ENV: 'production' }, '127.0.0.1')
		).toBeNull();
		expect(
			personalStoreFor({ HARNESS_PERSONAL_MOCK: '1', HARNESS_HUB_ENV: 'production' }, '127.0.0.1')
		).toBeNull();
		expect(personalStoreFor({ HARNESS_PERSONAL_MOCK: '1' }, 'hub.example.com')).toBeNull();
	});
});

describe('servePersonal live persistent store (mock off)', () => {
	test('persists scope, agents, tools and channels across requests in the owner bucket', async () => {
		const objects = new Map<string, string>();
		const bucket = {
			get: async (k: string) => (objects.has(k) ? { text: async () => objects.get(k)! } : null),
			put: async (k: string, v: string) => void objects.set(k, v)
		};
		const deps = Object.assign(depsWith(sessionFor(ownerId), null), { bucket });
		expect(await (await servePersonal(get(), deps)).json()).toMatchObject({
			mock: false,
			scope: 'both',
			agents: []
		});
		const scoped = await servePersonal(post({ action: 'set-scope', scope: 'personal' }), deps);
		expect(scoped.status).toBe(200);
		expect(await scoped.json()).toMatchObject({ mock: false, scope: 'personal' });
		const created = await servePersonal(
			post({
				action: 'create-agent',
				name: 'Dad',
				scope: 'personal',
				instructions: 'Follow chess games.',
				follows: ['Dad'],
				tools: ['imessage']
			}),
			deps
		);
		expect(created.status).toBe(200);
		const dadId =
			((await created.json()) as { agents: { id: string; name: string }[] }).agents.find(
				(a) => a.name === 'Dad'
			)?.id ?? '';
		expect(dadId).not.toBe('');
		await servePersonal(post({ action: 'add-tool', agentId: dadId, tool: 'calendar' }), deps);
		await servePersonal(
			post({ action: 'add-channel', agentId: dadId, channel: 'Family chess' }),
			deps
		);
		expect(await (await servePersonal(get(), deps)).json()).toMatchObject({
			mock: false,
			scope: 'personal',
			agents: [
				{
					id: dadId,
					name: 'Dad',
					scope: 'personal',
					instructions: 'Follow chess games.',
					follows: ['Dad'],
					tools: ['imessage', 'calendar'],
					channels: ['Family chess']
				}
			]
		});
	});
});
