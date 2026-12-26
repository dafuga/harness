import { DatabaseSync } from 'node:sqlite';
import { expect, onTestFinished, test, vi } from 'vitest';
import { TrackerSyncAuthService } from '../../../../src/services/networking-security/TrackerSyncAuthService';
import { TrackerPersistenceService } from '../../../../src/services/projects-sessions/TrackerPersistenceService';
import { TrackerOutgoingDraftService } from '../../../../src/services/projects-sessions/TrackerOutgoingDraftService';
import type { TrackerOutgoingSender } from '../../../../src/services/projects-sessions/TrackerOutgoingDraftService.types';
import { outgoingDraftOwnerApi } from '../../../../src/services/projects-sessions/tracker-outgoing-draft-service/outgoingDraftOwnerApi';
import { serveOutgoingDrafts } from '../../src/routes/(projects-sessions)/api/outgoing-drafts/serveOutgoingDrafts';
import type { OutgoingDraftDeps } from '../../src/routes/(projects-sessions)/api/outgoing-drafts/serveOutgoingDrafts.types';

const id = '77ecc6dd-7d69-4c9c-9981-2804ecc6f93c';
const approval = { id, revision: 1, action: 'send' };
const fields = { to: ['team'], cc: [], body: 'Review me' };
const now = 1795815000000;
const key = 'synthetic-key-for-owner-fixture-only';

function tracker() {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	const store = new TrackerPersistenceService(database, 'hub', { now: () => now });
	const itemId = 'drafttask1';
	store.appendLocal({ itemId, fields: { title: 'Fixture draft task' } });
	const send = vi
		.fn<TrackerOutgoingSender>()
		.mockResolvedValue({ kind: 'sent', receipt: { reference: 'host-id' } });
	const service = new TrackerOutgoingDraftService(store, { now: () => now, provider: () => send });
	const message = { ...fields, channel: 'slack', account: 'fixture' };
	service.create({ id, itemId, message }, { kind: 'agent', by: 'fixture' });
	const auth = new TrackerSyncAuthService(key);
	const fetcher: typeof fetch = async (target, options) => {
		const request = new Request(target, options);
		const pathAndQuery = new URL(request.url).pathname;
		return outgoingDraftOwnerApi(
			{ service, auth },
			{ method: request.method, pathAndQuery, headers: request.headers },
			await request.text(),
			now
		);
	};
	return { send, fetcher };
}

function fixture() {
	const { send, fetcher } = tracker();
	const resolve = vi.fn<NonNullable<OutgoingDraftDeps['sessions']>['resolve']>().mockResolvedValue({
		kind: 'browser',
		resource: 'projects',
		idHash: 'fixture',
		parentHash: null,
		revokedAt: null,
		createdAt: now,
		expiresAt: now + 1000,
		actor: { id: 'owner', email: 'owner@example.test', name: 'Owner', emailVerified: true }
	});
	const call = (action?: object, transport = fetcher) => {
		const request = new Request(
			'https://hub.example.test/api/outgoing-drafts',
			action && {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(action)
			}
		);
		return serveOutgoingDrafts(request, {
			ownerId: 'owner',
			sessions: { resolve },
			now,
			fetcher: transport,
			gateway: { origin: 'https://tracker.example.test', key }
		});
	};
	return { send, call, fetcher };
}

test('edit invalidates approval and competing approvals deliver the reviewed revision once', async () => {
	const { call, send } = fixture();
	expect(await (await call()).json()).toMatchObject([{ id, revision: 1, canSend: true }]);
	const message = { ...fields, body: 'Edited' };
	expect(await (await call({ ...approval, action: 'edit', message })).json()).toMatchObject({
		revision: 2
	});
	expect((await call(approval)).status).toBe(409);
	expect(send).not.toHaveBeenCalled();
	const approved = { ...approval, revision: 2 };
	const responses = await Promise.all([call(approved), call(approved)]);
	expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
	expect(await responses.find((r) => r.ok)?.json()).toMatchObject({
		id,
		revision: 2,
		status: 'sent',
		receipt: { reference: 'host-id' }
	});
	expect(send).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining(message),
		expect.any(String)
	);
});

test('edit confirms the normalized recipients and subject but preserves body whitespace', async () => {
	const { call, send } = fixture();
	const message = { to: [' a@b.co '], cc: [' c@d.co '], subject: ' Review ', body: ' Text ' };
	const action = { ...approval, action: 'edit', message };
	const edited = {
		channel: 'gmail',
		account: 'fixture',
		to: ['a@b.co'],
		cc: ['c@d.co'],
		subject: 'Review',
		body: ' Text '
	};
	const respond = (change: Partial<typeof edited>) =>
		call(action, async () =>
			Response.json({
				id,
				revision: 2,
				status: 'draft',
				delivery: 'idle',
				message: { ...edited, ...change }
			})
		);
	expect((await respond({})).status).toBe(200);
	for (const change of [{ to: ['c@d.co'] }, { cc: [] }, { subject: 'Else' }, { body: 'Text' }]) {
		const response = await respond(change);
		expect(response.status).toBe(503);
		expect(await response.json()).toEqual({ error: 'drafts-unavailable' });
	}
	expect(send).not.toHaveBeenCalled();
});

test('discard prevents delivery', async () => {
	const { call, send } = fixture();
	expect(await (await call({ ...approval, action: 'discard' })).json()).toMatchObject({
		status: 'discarded'
	});
	expect((await call(approval)).status).toBe(409);
	expect(send).not.toHaveBeenCalled();
});

test('a lost response after dispatch cannot cause a second delivery', async () => {
	const { call, send, fetcher } = fixture();
	const result = await call(approval, async (...args) => {
		await fetcher(...args);
		throw new Error('connection lost');
	});
	expect(await result.json()).toEqual({ error: 'unconfirmed' });
	expect((await call(approval)).status).toBe(409);
	expect(send).toHaveBeenCalledTimes(1);
});

test.each(['failed', 'unconfirmed'] as const)(
	'reports %s without reusing approval',
	async (kind) => {
		const { call, send } = fixture();
		send.mockResolvedValueOnce({ kind });
		expect(await (await call(approval)).json()).toMatchObject({
			status: 'draft',
			delivery: kind,
			revision: kind === 'failed' ? 2 : 1
		});
		expect((await call(approval)).status).toBe(409);
		expect(send).toHaveBeenCalledTimes(1);
	}
);

test('rejects unauthorized requests, unsupported methods, missing gateway, malformed inputs, and bad GET payloads', async () => {
	const { call } = fixture();
	expect(
		await (await call(undefined, async () => Response.json({ invalid: true }))).json()
	).toEqual({ error: 'drafts-unavailable' });
	const base = 'https://hub.example.test/api/outgoing-drafts';
	const session = {
		kind: 'browser' as const,
		resource: 'projects',
		idHash: 'fixture',
		parentHash: null,
		revokedAt: null,
		createdAt: now,
		expiresAt: now + 1000,
		actor: { id: 'owner', email: 'owner@example.test', name: 'Owner', emailVerified: true as const }
	};
	const deps: OutgoingDraftDeps = {
		ownerId: 'owner',
		sessions: { resolve: vi.fn().mockResolvedValue(session) },
		now,
		fetcher: async () => Response.json([]),
		gateway: { origin: 'https://tracker.example.test', key }
	};
	expect(
		(
			await serveOutgoingDrafts(new Request(base), {
				...deps,
				sessions: {
					resolve: vi.fn().mockResolvedValue({ ...session, resource: 'project:other' })
				}
			})
		).status
	).toBe(403);
	expect((await serveOutgoingDrafts(new Request(base, { method: 'PUT' }), deps)).status).toBe(405);
	expect((await serveOutgoingDrafts(new Request(base), { ...deps, gateway: null })).status).toBe(
		503
	);
	expect(
		(
			await serveOutgoingDrafts(
				new Request(base, {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: '{'
				}),
				deps
			)
		).status
	).toBe(400);
	expect(await (await call(undefined, async () => Response.json([{ id }]))).json()).toEqual({
		error: 'drafts-unavailable'
	});
});
