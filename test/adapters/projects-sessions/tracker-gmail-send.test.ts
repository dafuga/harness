import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { configuredOutgoingProvider } from '../../../src/services/projects-sessions/tracker-node-service/configuredOutgoingProvider';
import { expect, onTestFinished, test, vi } from 'vitest';
import { TrackerGmailSendAdapter } from '../../../src/adapters/projects-sessions/TrackerGmailSendAdapter';
import type { TrackerOutgoingMessage } from '../../../src/repositories/projects-sessions/TrackerOutgoingDraftRepository.types';

const account = 'sender@example.test';
const attempt = '77ecc6dd-7d69-4c9c-9981-2804ecc6f93c';
const message: TrackerOutgoingMessage = {
	channel: 'gmail',
	account,
	to: ['receiver@example.test'],
	cc: ['copy@example.test'],
	subject: 'Re: [Harness test] Fixture',
	thread: { id: 'thread-1', label: 'Original thread' },
	body: 'This is a fixture test.'
};
const original = {
	messages: [
		{
			id: 'inbound-1',
			threadId: 'thread-1',
			payload: {
				headers: [
					{ name: 'Message-ID', value: '<original@example.test>' },
					{ name: 'References', value: '<previous@example.test>' },
					{ name: 'Subject', value: '[Harness test] Fixture' }
				]
			}
		}
	]
};

function fixture(selfTestThread?: string) {
	const fetcher = vi.fn<typeof fetch>();
	const adapter = new TrackerGmailSendAdapter({
		account,
		selfTestThread,
		readAccessToken: async () => 'synthetic-token',
		fetcher
	});
	return { fetcher, adapter };
}

test('submits the reviewed MIME body with the authorized account and Gmail reply headers', async () => {
	const { adapter, fetcher } = fixture();
	fetcher.mockResolvedValueOnce(Response.json(original));
	fetcher.mockResolvedValueOnce(Response.json({ id: 'sent-1', threadId: 'thread-1' }));
	await expect(adapter.send(message, attempt)).resolves.toEqual({
		kind: 'sent',
		receipt: {
			reference: 'sent-1',
			url: 'https://mail.google.com/mail/u/sender%40example.test/#all/thread-1'
		}
	});
	expect(fetcher).toHaveBeenCalledTimes(2);
	expect(String(fetcher.mock.calls[0][0])).toContain(
		'/users/sender%40example.test/threads/thread-1?'
	);
	const selection = new URL(String(fetcher.mock.calls[0][0])).searchParams;
	expect(selection.get('format')).toBe('metadata');
	expect(selection.get('fields')).toBe('messages(threadId,payload(headers(name,value)))');
	expect(selection.getAll('metadataHeaders')).toEqual(['Message-ID', 'Subject', 'References']);
	const [url, options] = fetcher.mock.calls[1];
	expect(url).toBe(
		'https://gmail.googleapis.com/gmail/v1/users/sender%40example.test/messages/send'
	);
	expect(options?.method).toBe('POST');
	expect(options?.redirect).toBe('error');
	const prepared = JSON.parse(String(options?.body));
	expect(prepared.threadId).toBe('thread-1');
	const mime = Buffer.from(prepared.raw, 'base64url').toString();
	expect(mime).toContain('To: receiver@example.test');
	expect(mime).toContain('Cc: copy@example.test');
	expect(mime).toContain('Subject: Re: [Harness test] Fixture');
	expect(mime).toContain('In-Reply-To: <original@example.test>');
	expect(mime).toContain('References: <previous@example.test>\r\n <original@example.test>');
	expect(mime).toContain('Message-ID: <' + attempt + '@example.test>');
	expect(mime).toContain(Buffer.from(message.body).toString('base64'));
});

test('refuses a mismatched account or subject before sending and treats a lost delivery as unconfirmed', async () => {
	const { adapter, fetcher } = fixture();
	await expect(
		adapter.send({ ...message, account: 'other@example.test' }, attempt)
	).resolves.toEqual({ kind: 'failed' });
	expect(fetcher).not.toHaveBeenCalled();
	fetcher.mockResolvedValueOnce(Response.json(original));
	await expect(adapter.send({ ...message, subject: 'Different' }, attempt)).resolves.toEqual({
		kind: 'failed'
	});
	expect(fetcher).toHaveBeenCalledTimes(1);
	fetcher.mockResolvedValueOnce(Response.json(original));
	fetcher.mockRejectedValueOnce(new Error('lost response'));
	await expect(adapter.send(message, attempt)).resolves.toEqual({ kind: 'unconfirmed' });
	expect(fetcher).toHaveBeenCalledTimes(3);
});

test('a live test binding refuses any other recipient, copy, thread or subject before reading Gmail', async () => {
	const { adapter, fetcher } = fixture('thread-1');
	const allowed = { ...message, to: [account], cc: [], subject: '[Harness test] Fixture' };
	for (const changes of [
		{ to: ['other@example.test'] },
		{ to: [account, account] },
		{ cc: [account] },
		{ thread: { id: 'other-thread', label: 'Other thread' } },
		{ thread: undefined },
		{ subject: 'Unlabelled' },
		{ subject: 'Re: [Harness test] Fixture' }
	]) {
		await expect(adapter.send({ ...allowed, ...changes }, attempt)).resolves.toEqual({
			kind: 'failed'
		});
	}
	expect(fetcher).not.toHaveBeenCalled();
	fetcher.mockResolvedValueOnce(Response.json(original));
	fetcher.mockResolvedValueOnce(Response.json({ id: 'sent-1', threadId: 'thread-1' }));
	await expect(adapter.send(allowed, attempt)).resolves.toMatchObject({ kind: 'sent' });
	expect(fetcher).toHaveBeenCalledTimes(2);
});

function pinnedFixture() {
	const dir = mkdtempSync(join(tmpdir(), 'gmail-reply-'));
	onTestFinished(() => {
		vi.unstubAllGlobals();
		rmSync(dir, { recursive: true, force: true });
	});
	const gmail = join(dir, 'binding');
	const tokenDriver = join(dir, 'driver');
	const replyTo = message.to[0];
	const replyThread = 'a11b';
	const config = {
		version: 1 as const,
		node: 'hub',
		role: 'hub' as const,
		database: ':memory:',
		apiPort: 1,
		syncPort: 2,
		legacyFenceFile: 'unused',
		syncSecretFile: 'unused'
	};
	const binding = { account, tokenDriver, replyTo, replyThread };
	const writeDriver = (target: string) => {
		const packet = { account, threadId: replyThread, replyTo: target, accessToken: 'synthetic' };
		writeFileSync(tokenDriver, `#!/bin/sh\nprintf '%s' '${JSON.stringify(packet)}'\n`, {
			mode: 0o700
		});
	};
	writeDriver('other@example.test');
	writeFileSync(gmail, JSON.stringify(binding), { mode: 0o600 });
	return { config, gmail, binding, replyTo, replyThread, writeDriver };
}

test('MOCK pinned reply driver matches the reviewed thread and recipient before accessing Gmail', async () => {
	const { config, gmail, binding, replyTo, replyThread, writeDriver } = pinnedFixture();
	const provider = configuredOutgoingProvider(config, { gmail })!;
	const allowed = { ...message, cc: [], thread: { id: replyThread, label: 'Chess' } };
	const fetcher = vi.fn<typeof fetch>();
	vi.stubGlobal('fetch', fetcher);
	for (const changes of [
		{ cc: [account] },
		{ to: [account] },
		{ to: [replyTo, account] },
		{ thread: undefined },
		{ thread: message.thread },
		{ account: 'other@example.test' }
	])
		expect(provider({ ...allowed, ...changes })).toBeUndefined();
	const send = provider(allowed)!;
	await expect(send(allowed, attempt)).resolves.toEqual({ kind: 'failed' });
	expect(fetcher).not.toHaveBeenCalled();
	writeDriver(replyTo);
	await expect(send({ ...allowed, to: [account] }, attempt)).resolves.toEqual({ kind: 'failed' });
	expect(fetcher).not.toHaveBeenCalled();
	fetcher.mockResolvedValueOnce(
		Response.json({ messages: [{ ...original.messages[0], threadId: replyThread }] })
	);
	fetcher.mockResolvedValueOnce(Response.json({ id: 'sent', threadId: replyThread }));
	await expect(send(allowed, attempt)).resolves.toMatchObject({ kind: 'sent' });
	expect(fetcher).toHaveBeenCalledTimes(2);
	for (const invalid of [
		{ replyTo: undefined },
		{ replyThread: undefined },
		{ selfTestThread: replyThread }
	]) {
		writeFileSync(gmail, JSON.stringify({ ...binding, ...invalid }));
		expect(() => configuredOutgoingProvider(config, { gmail })).toThrow();
	}
});
