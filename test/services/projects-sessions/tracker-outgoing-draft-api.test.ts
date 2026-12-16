import { TrackerGmailSendAdapter } from '../../../src/adapters/projects-sessions/TrackerGmailSendAdapter';
import { DatabaseSync } from 'node:sqlite';
import { expect, onTestFinished, test, vi } from 'vitest';
import { TrackerSyncAuthService } from '../../../src/services/networking-security/TrackerSyncAuthService';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';

const now = () => 1795815000000;
const itemId = 'drafttask1';
const id = '77ecc6dd-7d69-4c9c-9981-2804ecc6f93c';
const fleetPath = '/sync/outgoing-drafts';
const ownerPath = '/sync/owner/outgoing-drafts';

const draft = {
	id,
	itemId,
	message: {
		channel: 'gmail',
		account: 'sender@example.test',
		subject: 'Chess',
		thread: { id: 'abc', label: 'Chess' },
		to: ['recipient@example.test'],
		cc: [],
		body: 'Private fixture text'
	}
};

function fixture() {
	vi.useFakeTimers({ now: now() });
	onTestFinished(() => {
		vi.useRealTimers();
	});
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	const fleet = new TrackerSyncAuthService('synthetic-fleet-key');
	const owner = new TrackerSyncAuthService('synthetic-owner-key');
	const fetcher = vi.fn<typeof fetch>();
	const adapter = new TrackerGmailSendAdapter({
		account: draft.message.account,
		fetcher,
		readAccessToken: async () => 'fixture'
	});
	const send = vi.fn(adapter.send.bind(adapter));
	const runtime = new TrackerNativeRuntimeService(database, {
		node: 'hub',
		role: 'hub',
		now,
		syncResponder: { auth: fleet, outgoingOwnerAuth: owner },
		outgoingProvider: (message) => (adapter.matches(message) ? send : undefined)
	});
	runtime.store.appendLocal({ itemId, fields: { title: 'Fixture draft task' } });
	const call = (pathAndQuery: string, input?: object, key?: TrackerSyncAuthService) => {
		const body = input === undefined ? undefined : JSON.stringify(input);
		const method = body === undefined ? 'GET' : 'POST';
		const signature = { method, pathAndQuery, body };
		const headers = new Headers({
			'x-tracker-node': 'agent-host',
			'x-tracker-as': 'Daniel',
			...(key && { authorization: key.authorizationHeader(signature, now()) })
		});
		return runtime.sync!.handle({
			...signature,
			body: new Request('https://fixture.test', { method, body }).body,
			headers
		});
	};
	return { fleet, owner, call, send, fetcher };
}

async function verifyReview({ call, fleet, owner }: ReturnType<typeof fixture>) {
	const created = await call(fleetPath, draft, fleet);
	expect(created.status).toBe(201);
	expect(await created.json()).toEqual({
		id,
		itemId,
		channel: 'gmail',
		status: 'draft',
		delivery: 'idle',
		revision: 1
	});
	expect(await call(ownerPath, undefined, fleet)).toMatchObject({ status: 403 });
	expect(await call(ownerPath)).toMatchObject({ status: 403 });
	const listed = await call(ownerPath, undefined, owner);
	expect(listed.headers.get('cache-control')).toBe('private, no-store');
	expect(await listed.json()).toEqual([
		{
			...draft,
			canSend: true,
			by: 'agent-host',
			at: now(),
			revision: 1,
			conversationId: 'cos',
			receipt: null,
			status: 'draft',
			delivery: 'idle',
			updatedBy: 'agent-host',
			updatedAt: now()
		}
	]);
}

test('fleet creation returns a redacted receipt and only the owner grant can authorize delivery', async () => {
	const context = fixture();
	await verifyReview(context);
	const { call, fleet, owner, send, fetcher } = context;

	const action = { id, revision: 1, action: 'send' };
	expect(await call(ownerPath, action, fleet)).toMatchObject({ status: 403 });
	expect(await call(fleetPath, action, owner)).toMatchObject({ status: 401 });
	expect(await call(ownerPath, { ...action, by: 'Daniel' }, owner)).toMatchObject({ status: 400 });
	expect(send).not.toHaveBeenCalled();
	const edit = { to: draft.message.to, cc: [], subject: 'Chess', body: 'Reviewed body' };
	const edited = await call(ownerPath, { ...action, action: 'edit', message: edit }, owner);
	expect(edited.status).toBe(200);
	expect((await call(ownerPath, action, owner)).status).toBe(409);
	expect(fetcher).not.toHaveBeenCalled();
	const headers = [
		{ name: 'Subject', value: 'Chess' },
		{ name: 'Message-ID', value: '<parent@example.test>' }
	];
	fetcher.mockResolvedValueOnce(
		Response.json({ messages: [{ threadId: 'abc', payload: { headers } }] })
	);
	fetcher.mockResolvedValueOnce(Response.json({ id: 'fixture-delivery', threadId: 'abc' }));
	const latest = { ...action, revision: 2 };
	const sent = await call(ownerPath, latest, owner);
	const payload = JSON.parse(String(fetcher.mock.calls[1][1]?.body));
	expect(Buffer.from(payload.raw, 'base64url').toString()).toContain(
		Buffer.from(edit.body).toString('base64')
	);
	expect(sent.status).toBe(200);
	expect(await sent.json()).toMatchObject({
		status: 'sent',
		updatedBy: 'Daniel',
		receipt: { reference: 'fixture-delivery' }
	});
	expect(await call(ownerPath, latest, owner)).toMatchObject({ status: 409 });
	expect(send).toHaveBeenCalledTimes(1);
});

test('fleet show and discard work by prefix for the owning peer and block cross-peer or sent drafts', async () => {
	const { call, fleet, owner } = fixture();
	const prefix = id.slice(0, 8);
	expect((await call(fleetPath, draft, fleet)).status).toBe(201);
	const shown = await call(`${fleetPath}/${prefix}`, undefined, fleet);
	expect(shown.status).toBe(200);
	expect(shown.headers.get('cache-control')).toBe('private, no-store');
	expect(await shown.json()).toMatchObject({
		id,
		itemId,
		status: 'draft',
		message: draft.message
	});
	const discarded = await call(`${fleetPath}/${prefix}/discard`, {}, fleet);
	expect(discarded.status).toBe(200);
	expect(await discarded.json()).toEqual({
		id,
		itemId,
		channel: 'gmail',
		status: 'discarded',
		delivery: 'idle',
		revision: 1
	});
	expect((await call(`${fleetPath}/${prefix}/discard`, {}, fleet)).status).toBe(409);
	expect((await call(ownerPath, { id, revision: 1, action: 'send' }, owner)).status).toBe(409);
});

test('spoke relays show and discard requests to the hub with node identity', async () => {
	const hubDb = new DatabaseSync(':memory:');
	const spokeDb = new DatabaseSync(':memory:');
	onTestFinished(() => {
		hubDb.close();
		spokeDb.close();
	});
	const secret = 'synthetic-spoke-key';
	const fleet = new TrackerSyncAuthService(secret);
	const hub = new TrackerNativeRuntimeService(hubDb, {
		node: 'hub',
		role: 'hub',
		syncResponder: { auth: fleet }
	});
	hub.store.appendLocal({ itemId, fields: { title: 'Spoke draft task' } });
	const spoke = new TrackerNativeRuntimeService(spokeDb, {
		node: 'spoke-mb2',
		role: 'spoke',
		links: [
			{
				link: 'hub',
				secret,
				transport: async (req) => {
					const res = await hub.sync!.handle({
						method: req.method,
						pathAndQuery: req.pathAndQuery,
						headers: new Headers(req.headers),
						body: new Request('https://hub.test', { method: req.method, body: req.body }).body
					});
					const data = await res.json();
					if (!res.ok) throw Object.assign(new Error(data.error), { status: res.status });
					return data;
				}
			}
		]
	});
	const created = await spoke.outgoingDrafts.route(
		new Request('http://local/outgoing-drafts', { method: 'POST', body: JSON.stringify(draft) })
	);
	expect(created.status).toBe(201);
	const prefix = id.slice(0, 8);
	const shown = await spoke.outgoingDrafts.route(
		new Request(`http://local/outgoing-drafts/${prefix}`)
	);
	expect(shown.status).toBe(200);
	expect(await shown.json()).toMatchObject({ id, by: 'spoke-mb2', message: draft.message });
	const discarded = await spoke.outgoingDrafts.route(
		new Request(`http://local/outgoing-drafts/${prefix}/discard`, { method: 'POST' })
	);
	expect(discarded.status).toBe(200);
	expect(await discarded.json()).toMatchObject({ id, status: 'discarded' });
});
