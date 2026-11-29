import { measureWorkload } from '../../../../test/support/measureWorkload';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type {
	ScopeKeys,
	SealedChainEntry,
	SealedDeviceKeys
} from '../../../remote/src/models/networking-security/Sealed.types';
import { agentChatProof } from '../../../remote/src/utils/networking-security/agentChatProof';
import { fromBase64Url } from '../../../remote/src/utils/networking-security/remoteBytes';
import {
	openSealedAgentChat,
	sealedAgentChat
} from '../../../remote/src/utils/networking-security/sealedAgentChat';
import type {
	AgentChatMessagePage,
	SealedAgentChatMessage
} from '../../../remote/src/utils/networking-security/sealedAgentChat.types';
import {
	openSealedAgentChatThread,
	sealedAgentChatThread
} from '../../../remote/src/utils/networking-security/sealedAgentChatThread';
import type { SealedAgentChatThread } from '../../../remote/src/utils/networking-security/sealedAgentChatThread.types';
import {
	chainEntryHash,
	sealedChainEntry
} from '../../../remote/src/utils/networking-security/sealedChainEntry';
import { scopeName } from '../../../remote/src/utils/networking-security/sealedScopeKeys';
import { expectNoPlaintext } from '../../../remote/test/support/plaintextCanary';
import { enrollAgentChatFixture } from '../support/agentChatFixture';
import { startSync } from '../support/syncFixture';
import type { SyncFixture } from '../support/syncFixture.types';

const account = 'google:fixture-a';
const title = 'Opaque Canary Project Prairie Yard';
const content = { kind: 'you', text: 'Opaque Canary Please report the finished porch.' } as const;
let worker: SyncFixture;
let owner: SealedDeviceKeys;
let receiver: SealedDeviceKeys;
let keys: ScopeKeys;
let genesis: SealedChainEntry;

beforeEach(async () => {
	worker = await startSync({ migrations: ['0010-agent-chat'] });
	({ owner, receiver, keys, genesis } = await enrollAgentChatFixture(worker, account));
}, 120_000);

afterEach(async () => worker?.stop());

function writeChain(entry: SealedChainEntry) {
	return worker.call('session-a', 'POST', 'chain', {
		body: entry,
		headers: { 'X-Harness-Device': owner.deviceId }
	});
}

async function request(
	spec: { method?: string; tail?: string; body?: unknown; session?: string },
	device = owner
) {
	const { method = 'GET', tail = '', body, session = 'session-a' } = spec;
	const path = 'chats/' + scopeName(keys) + tail;
	const proof = await agentChatProof(
		{
			account,
			device: device.deviceId,
			method,
			path: '/api/sync/v1/' + path,
			body: body === undefined ? '' : JSON.stringify(body)
		},
		device.signing.privateKey,
		Date.now()
	);
	return worker.call(session, method, path, {
		body,
		headers: { 'X-Harness-Device': device.deviceId, 'X-Harness-Chat-Proof': proof }
	});
}

async function createThread() {
	const summary = await sealedAgentChatThread(
		keys,
		{
			conversation: 'test-case-123',
			title,
			targetDevice: receiver.deviceId
		},
		1
	);
	const thread = '/' + summary.chatId;
	const body = { envelope: summary.envelope };
	const write = { method: 'PUT', tail: thread, body };
	expect((await request(write)).status).toBe(201);
	expect((await request(write)).status).toBe(200);
	return thread;
}

async function checkCiphertext(chats: SealedAgentChatThread[], envelope: string) {
	const threadRows = await worker.db.prepare('SELECT * FROM agent_chats').all();
	const messageRows = await worker.db.prepare('SELECT * FROM agent_chat_messages').all();
	expectNoPlaintext(
		[
			...worker.sent,
			JSON.stringify(threadRows.results),
			JSON.stringify(messageRows.results),
			...chats.map((chat) => fromBase64Url(chat.envelope)),
			fromBase64Url(envelope),
			JSON.stringify(await worker.objectRows(account))
		],
		[title, content.text]
	);
}

async function checkPaging(thread: string, sealed: SealedAgentChatMessage, sequence: number) {
	const chatId = sealed.chatId;
	const listing = (await (await request({})).json()) as { chats: SealedAgentChatThread[] };
	expect(listing.chats).toEqual([
		{
			chatId,
			revision: 1,
			envelope: expect.any(String),
			updatedAt: expect.any(Number),
			readSequence: 0,
			unread: 1
		}
	]);
	expect((await openSealedAgentChatThread(keys, listing.chats[0]!)).title).toBe(title);
	expect(
		await (await request({ method: 'POST', tail: thread + '/read', body: sequence })).json()
	).toEqual({
		readSequence: sequence
	});
	expect(await (await request({ tail: thread + '?before=' + sequence })).json()).toEqual({
		messages: [],
		more: false
	});
	expect(await (await request({ tail: thread + '?after=' + (sequence - 1) })).json()).toEqual({
		messages: [{ ...sealed, sequence, delivery: 'delivered' }],
		more: false
	});

	return listing;
}

test('sealed chat stores a summary and paged messages, queues one delivery after retry, and acknowledges it', () =>
	measureWorkload(
		'hub.endpoint.api-sync-v1-path',
		'encrypted-chat-delivery-lifecycle',
		async () => {
			const thread = await createThread();
			const chatId = thread.slice(1);
			const value = {
				messageId: 'reply-1',
				at: Date.now(),
				recipientDevice: receiver.deviceId,
				content
			};
			const sealed = await sealedAgentChat(keys, chatId, value);
			const call = {
				method: 'POST',
				tail: thread,
				body: { envelope: sealed.envelope, target: receiver.deviceId }
			};
			const first = await request(call);
			expect(first.status).toBe(201);
			const { sequence } = (await first.json()) as { sequence: number };
			const retry = await request(call);
			expect(retry.status).toBe(200);
			expect(await retry.json()).toEqual({ sequence });
			expect(await (await request({ tail: '/outbox' })).json()).toEqual({
				messages: [],
				more: false
			});
			const outbox = (await (
				await request({ tail: '/outbox' }, receiver)
			).json()) as AgentChatMessagePage;
			expect(outbox.messages).toEqual([{ ...sealed, sequence, delivery: 'queued' }]);
			expect(await openSealedAgentChat(keys, chatId, outbox.messages[0]!)).toEqual(value);

			const ack = { method: 'PUT', tail: '/outbox/' + sealed.id, body: { status: 'delivered' } };
			expect((await request(ack)).status).toBe(409);
			expect(await (await request(ack, receiver)).json()).toEqual({ delivery: 'delivered' });
			expect(await (await request(ack, receiver)).json()).toEqual({ delivery: 'delivered' });
			expect(await (await request({ tail: '/outbox' }, receiver)).json()).toEqual({
				messages: [],
				more: false
			});

			const listing = await checkPaging(thread, sealed, sequence);
			await checkCiphertext(listing.chats, sealed.envelope);
		}
	));

test('chat denies unsigned requests, other accounts, malformed writes and revoked devices', async () => {
	const thread = await createThread();
	const path = 'chats/' + scopeName(keys) + thread;
	const unsigned = await worker.call('session-a', 'GET', path, {
		headers: { 'X-Harness-Device': owner.deviceId }
	});
	expect(unsigned.status).toBe(403);
	expect((await request({ tail: thread, session: 'session-b' })).status).toBe(403);
	expect(
		(await request({ method: 'POST', tail: thread, body: { text: 'unsealed request' } })).status
	).toBe(400);
	expect(await (await request({ tail: thread + '?before=1&after=0' })).json()).toEqual({
		error: 'invalid-cursor'
	});
	const revoked = await sealedChainEntry(owner, {
		seq: 1,
		prev: await chainEntryHash(genesis),
		at: Date.now(),
		by: owner.deviceId,
		body: { type: 'revoke', device: receiver.deviceId }
	});
	expect((await writeChain(revoked)).status).toBe(201);
	expect((await request({ tail: thread }, receiver)).status).toBe(403);
	expect((await request({ tail: thread })).status).toBe(200);
	const stale = await sealedAgentChat(keys, thread.slice(1), {
		messageId: 'late',
		at: Date.now(),
		content
	});
	expect(
		(await request({ method: 'POST', tail: thread, body: { envelope: stale.envelope } })).status
	).toBe(400);
});
