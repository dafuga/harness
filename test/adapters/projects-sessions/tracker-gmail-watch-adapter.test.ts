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
		criteria: { threadId: '1a248b8112a2e0c4' },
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

it('TrackerGmailWatchAdapter matches thread replies, ignores self-sent/drafts, strips quotes/HTML, and redacts secrets', async () => {
	const calls: string[] = [];
	const fetcher = (async (input: string | URL) => {
		calls.push(String(input));
		return new Response(JSON.stringify(threadFixturePayload()), {
			status: 200,
			headers: { 'content-type': 'application/json' }
		});
	}) as unknown as typeof fetch;

	const adapter = new TrackerGmailWatchAdapter({
		account: 'daniel@example.com',
		readAccessToken: async () => 'ya29.fake-access-token',
		fetcher
	});

	const result = await adapter.poll([gmailWatch()]);
	expect(calls).toHaveLength(1);
	expect(calls[0]).toContain('/threads/1a248b8112a2e0c4');
	expect(result.error).toBeUndefined();
	expect(result.events).toHaveLength(1);
	const matched = result.events[0];
	expect(matched.event.externalEventId).toBe('msg-reply');
	expect(matched.redacted.summary).toContain('Greymass CVP Defense Access covers members');
	expect(matched.redacted.summary).not.toContain('Original quoted text');
	expect(matched.redacted.summary).not.toContain('551199');
	expect(matched.redacted.summary).not.toContain('sk-ant-');
	expect(result.cursors.w_xbzn1r).toBe('msg-reply');
});

it('TrackerGmailWatchAdapter handles 401 as non-retryable and 429 as retryable with Retry-After backoff', async () => {
	const adapter401 = new TrackerGmailWatchAdapter({
		account: 'daniel@example.com',
		readAccessToken: async () => 'ya29.expired',
		fetcher: (async () => new Response('unauthorized', { status: 401 })) as unknown as typeof fetch
	});
	const res401 = await adapter401.poll([gmailWatch()]);
	expect(res401.error?.retryable).toBe(false);

	const adapter429 = new TrackerGmailWatchAdapter({
		account: 'daniel@example.com',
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

it('TrackerGmailWatchAdapter matches sender and subject watches via Gmail messages.list query', async () => {
	const fetcher = (async (input: string | URL) => {
		const url = String(input);
		if (url.includes('/messages?')) {
			return new Response(JSON.stringify({ messages: [{ id: 'm-subj-1', threadId: 't-99' }] }), {
				status: 200
			});
		}
		return new Response(
			JSON.stringify({
				id: 'm-subj-1',
				threadId: 't-99',
				labelIds: ['INBOX'],
				internalDate: String(Date.UTC(2026, 11, 6, 13, 0, 0)),
				payload: {
					headers: [
						{ name: 'From', value: 'billing@vendor.com' },
						{ name: 'Subject', value: 'Invoice Approved' }
					],
					body: { data: b64url('Your invoice is approved.') }
				}
			}),
			{ status: 200 }
		);
	}) as unknown as typeof fetch;

	const adapter = new TrackerGmailWatchAdapter({
		account: 'daniel@example.com',
		readAccessToken: async () => 'ya29.valid',
		fetcher
	});
	const result = await adapter.poll([
		gmailWatch({ id: 'w_subj', criteria: { sender: 'vendor.com', subject: 'Approved' } })
	]);
	expect(result.events).toHaveLength(1);
	expect(result.events[0]?.event.externalEventId).toBe('m-subj-1');
});

it('TrackerGmailWatchAdapter supports label, comma-separated multi-account, and broadcast watch selectors', async () => {
	const fetcher = (async () =>
		new Response(JSON.stringify(threadFixturePayload()), {
			status: 200,
			headers: { 'content-type': 'application/json' }
		})) as unknown as typeof fetch;

	const greymass = new TrackerGmailWatchAdapter({
		account: 'daniel@greymass.com',
		label: 'greymass',
		readAccessToken: async () => 'ya29.greymass',
		fetcher
	});
	expect(greymass.account).toBe('daniel@greymass.com');
	expect(greymass.label).toBe('greymass');

	const byLabel = await greymass.poll([gmailWatch({ id: 'w_label', account: 'greymass' })]);
	expect(byLabel.events).toHaveLength(1);
	expect(byLabel.events[0]?.event.account).toBe('daniel@greymass.com');
	expect(byLabel.events[0]?.event.accountLabel).toBe('greymass');

	const byList = await greymass.poll([
		gmailWatch({ id: 'w_list', account: 'personal, greymass' }),
		gmailWatch({ id: 'w_other', account: 'personal, admin' })
	]);
	expect(byList.events.map((e) => e.watchId)).toEqual(['w_list']);

	const broadcast = await greymass.poll([gmailWatch({ id: 'w_all', account: '' })]);
	expect(broadcast.events).toHaveLength(1);
	expect(broadcast.events[0]?.redacted.summary).toContain('daniel@greymass.com');

	expect(
		() =>
			new TrackerGmailWatchAdapter({
				account: 'daniel@greymass.com',
				label: 'bad,label',
				readAccessToken: async () => 'ya29.greymass'
			})
	).toThrow('label');
});
