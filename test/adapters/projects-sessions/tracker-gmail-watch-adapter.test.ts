import { expect, it } from 'vitest';
import { TrackerGmailWatchAdapter } from '../../../src/adapters/projects-sessions/TrackerGmailWatchAdapter';
import type { TrackerWatch } from '../../../src/repositories/projects-sessions/TrackerWatchRepository.types';

function b64url(text: string): string {
	return Buffer.from(text, 'utf8').toString('base64url');
}

function gmailWatch(overrides: Partial<TrackerWatch> = {}): TrackerWatch {
	return {
		id: 'w_xbzn1r',
		itemId: 'xbzn1r0000',
		channel: 'gmail',
		account: 'daniel@example.com',
		criteria: { sender: 'support@anthropic.com', threadId: '1a248b8112a2e0c4' },
		unblockOnReply: true,
		oneShot: true,
		cursor: null,
		state: 'active',
		createdAt: Date.UTC(2026, 11, 6, 0, 0, 0),
		updatedAt: Date.UTC(2026, 11, 6, 0, 0, 0),
		triggeredAt: null,
		...overrides
	};
}

function threadFixturePayload() {
	return {
		id: '1a248b8112a2e0c4',
		messages: [
			{
				id: 'msg-self',
				threadId: '1a248b8112a2e0c4',
				labelIds: ['SENT'],
				internalDate: String(Date.UTC(2026, 11, 6, 0, 30, 0)),
				payload: {
					headers: [
						{ name: 'From', value: 'Daniel <daniel@example.com>' },
						{ name: 'Subject', value: 'CVP Defense Access' }
					],
					body: { data: b64url('Does Greymass CVP Defense Access extend to claude.ai?') }
				}
			},
			{
				id: 'msg-draft',
				threadId: '1a248b8112a2e0c4',
				labelIds: ['DRAFT'],
				internalDate: String(Date.UTC(2026, 11, 6, 1, 0, 0)),
				payload: {
					headers: [{ name: 'From', value: 'support@anthropic.com' }],
					body: { data: b64url('Draft should be ignored') }
				}
			},
			{
				id: 'msg-reply',
				threadId: '1a248b8112a2e0c4',
				labelIds: ['INBOX'],
				internalDate: String(Date.UTC(2026, 11, 6, 12, 5, 0)),
				payload: {
					headers: [
						{ name: 'From', value: 'Anthropic Support <support@anthropic.com>' },
						{ name: 'Subject', value: 'Re: CVP Defense Access' }
					],
					parts: [
						{
							mimeType: 'text/plain',
							body: {
								data: b64url(
									'Yes, Greymass CVP Defense Access covers members. Code: 551199 and key sk-ant-secret1234567890abcd.\n\nOn Dec 6, 2026, Daniel wrote:\n> Original quoted text'
								)
							}
						}
					]
				}
			}
		]
	};
}

it('TrackerGmailWatchAdapter matches thread replies, ignores self-sent/drafts, discards unsolicited content and enforces the thread metadata projection', async () => {
	const calls: string[] = [];
	const fetcher = (async (input: string | URL, init: RequestInit) => {
		expect(init).toMatchObject({ method: 'GET', redirect: 'error' });
		calls.push(String(input));
		return new Response(JSON.stringify(threadFixturePayload()), {
			status: 200,
			headers: { 'content-type': 'application/json' }
		});
	}) as unknown as typeof fetch;

	const adapter = new TrackerGmailWatchAdapter({
		account: 'daniel@example.com',
		isActive: () => true,
		readAccessToken: async () => 'ya29.fake-access-token',
		fetcher
	});

	const baseline = await adapter.poll([gmailWatch()]);
	expect(baseline.events).toEqual([]);
	expect(baseline.cursors.w_xbzn1r).toContain('msg-reply');
	expect((await adapter.poll([gmailWatch({ cursor: baseline.cursors.w_xbzn1r })])).events).toEqual(
		[]
	);
	const result = await adapter.poll([gmailWatch({ cursor: 'ids:[]' })]);
	expect(calls).toHaveLength(3);
	const url = new URL(calls[0]);
	expect(url.origin + url.pathname).toBe(
		'https://gmail.googleapis.com/gmail/v1/users/daniel%40example.com/threads/1a248b8112a2e0c4'
	);
	expect([...url.searchParams]).toEqual([
		['format', 'metadata'],
		['metadataHeaders', 'From'],
		['fields', 'messages(id,threadId,labelIds,internalDate,payload/headers)']
	]);
	expect(result.events).toHaveLength(1);
	expect(result.events[0].event).toMatchObject({
		externalEventId: 'msg-reply',
		sender: 'support@anthropic.com',
		body: ''
	});
	expect(JSON.stringify(result)).not.toMatch(/Subject|CVP|551199|sk-ant-|quoted text/i);
});

it('TrackerGmailWatchAdapter handles 401 as non-retryable and 429 as retryable with Retry-After backoff', async () => {
	const adapter401 = new TrackerGmailWatchAdapter({
		account: 'daniel@example.com',
		isActive: () => true,
		readAccessToken: async () => 'ya29.expired',
		fetcher: (async () => new Response('unauthorized', { status: 401 })) as unknown as typeof fetch
	});
	const res401 = await adapter401.poll([gmailWatch()]);
	expect(res401.error?.retryable).toBe(false);

	const adapter429 = new TrackerGmailWatchAdapter({
		account: 'daniel@example.com',
		isActive: () => true,
		readAccessToken: async () => 'ya29.valid',
		fetcher: (async () =>
			new Response('rate limited', {
				status: 429,
				headers: { 'retry-after': '45' }
			})) as unknown as typeof fetch
	});
	const res429 = await adapter429.poll([gmailWatch()]);
	expect(res429.error?.retryable).toBe(true);
	expect(res429.retryAfterMs).toBe(45_000);
});

it('skips searches, invalid IDs, unpinned mailboxes and cancelled watches before reading credentials and rechecks at dispatch', async () => {
	let reads = 0;
	let active = true;
	let requests = 0;
	const adapter = new TrackerGmailWatchAdapter({
		account: 'daniel@example.com',
		isActive: () => active,
		readAccessToken: async () => {
			reads++;
			active = false;
			return 'mock';
		},
		fetcher: (async () => {
			requests++;
			throw new Error('no requests');
		}) as unknown as typeof fetch
	});
	const watch = gmailWatch();
	await adapter.poll([
		gmailWatch({ state: 'cancelled' }),
		gmailWatch({ account: '' }),
		gmailWatch({ account: 'other@example.com' }),
		gmailWatch({ criteria: { sender: 'vendor.com', subject: 'Approved' } }),
		gmailWatch({ criteria: { ...watch.criteria, subject: 'anything' } }),
		gmailWatch({ criteria: { ...watch.criteria, threadId: '../messages' } })
	]);
	expect(reads).toBe(0);
	await adapter.poll([watch]);
	expect(reads).toBe(1);
	expect(requests).toBe(0);
});

it('rejects own Gmail aliases even without SENT, mismatched thread responses and private provider errors', async () => {
	const account = 'me@gmail.com';
	const sender = 'm.e+inbox@googlemail.com';
	const watch = gmailWatch({
		account,
		criteria: { ...gmailWatch().criteria, sender },
		cursor: 'ids:[]'
	});
	const row = {
		id: 'new',
		threadId: watch.criteria.threadId,
		internalDate: '1764000000000',
		payload: { headers: [{ name: 'From', value: sender }] }
	};
	const adapter = new TrackerGmailWatchAdapter({
		account,
		isActive: () => true,
		readAccessToken: async () => 'MOCK',
		fetcher: (async () => Response.json({ messages: [row] })) as unknown as typeof fetch
	});
	expect((await adapter.poll([watch])).events).toEqual([]);
	row.threadId = 'elsewhere';
	expect((await adapter.poll([watch])).error).toBeDefined();
	const failed = new TrackerGmailWatchAdapter({
		account,
		isActive: () => true,
		readAccessToken: async () => {
			throw Object.assign(new Error('private driver diagnostic'), { status: 401 });
		}
	});
	expect(JSON.stringify(await failed.poll([watch]))).not.toContain('private driver diagnostic');
});
