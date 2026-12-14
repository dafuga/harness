import { describe, expect, test } from 'vitest';
import { createLinkedReadsSession, type LinkedBatchClient } from '../packages/hub/src/lib/preview/v13LinkedSession';
import {
	CONFIRM_TOKEN_TTL_MS,
	issueConfirmToken,
	submitFirstRealPageAnswer,
	type PendingAnswerState,
	type SensitiveConfirmKind
} from '../packages/hub/src/lib/preview/v13FirstRealPageRuntime';
import type { HomeOpenAsk, LinkedOpenAsks } from '../packages/hub/src/lib/preview/v13LinkedReadsAdapter';

function makeAsk(confirm: SensitiveConfirmKind, itemId = `ask-${confirm}`): HomeOpenAsk {
	return {
		itemId,
		agentId: 'Sample Builder',
		agentName: 'Sample Builder',
		title: `Approve ${confirm}`,
		question: `Confirm ${confirm} action?`,
		confirm,
		options: [
			{ label: 'Proceed now', effect: `Runs ${confirm}`, recommended: true },
			{ label: 'Hold', effect: 'Keeps state' }
		],
		since: '2026-12-14T15:00:00.000Z'
	};
}

function makeFakeClient(asks: HomeOpenAsk[], replyStatuses: Array<'sent' | 'refused' | 'unconfirmed'> = ['sent']) {
	const sentPayloads: Array<Record<string, unknown>> = [];
	let idx = 0;
	const client: LinkedBatchClient = {
		openAsks: async () => ({
			state: 'ready',
			linked: 1,
			answered: 1,
			value: { asks, total: asks.length, unreadable: 0, readAt: '2026-12-14T15:10:00.000Z' } satisfies LinkedOpenAsks
		}),
		taskDetail: async () => ({ state: 'not-connected' }),
		chiefMessages: async () => ({ state: 'not-connected' }),
		reminders: async () => ({ state: 'not-connected' }),
		agents: async () => ({ state: 'not-connected' }),
		plans: async () => ({ state: 'not-connected' }),
		send: async (msg) => {
			sentPayloads.push({ ...(msg as unknown as Record<string, unknown>) });
			const status = replyStatuses[Math.min(idx, replyStatuses.length - 1)] ?? 'sent';
			idx += 1;
			return { id: String(msg.id), status };
		},
		close: () => {}
	};
	return { client, sentPayloads };
}

describe('v13ConfirmToken guard (never trust confirmed:true alone; single-use, fresh, bound to ask/kind/option)', () => {
	test('rejects missing, stale, replayed, and mismatched tokens BEFORE send across deploy, money, secret', async () => {
		const now = 1_700_000_000_000;
		for (const kind of ['deploy', 'money', 'secret'] as const) {
			const ask = makeAsk(kind);
			const { client, sentPayloads } = makeFakeClient([ask], ['sent']);
			const session = createLinkedReadsSession(client);
			const pending: PendingAnswerState = { key: '', id: null };

			// 1. Missing token (even with confirmed: true) -> 0 sends
			const missing = await submitFirstRealPageAnswer({
				ask,
				payload: { option: 0, confirmed: true },
				linked: session,
				pending,
				confirmToken: null,
				now
			});
			expect(missing.ok).toBe(false);
			expect(missing.status).toBe('confirm-required');
			expect(missing.keepDraft).toBe(true);
			expect(sentPayloads).toHaveLength(0);

			// 2. Stale token -> 0 sends
			const staleTok = issueConfirmToken({ itemId: ask.itemId, confirm: kind, optionIndex: 0, now: now - CONFIRM_TOKEN_TTL_MS - 1 });
			const stale = await submitFirstRealPageAnswer({
				ask,
				payload: { option: 0, confirmed: true },
				linked: session,
				pending,
				confirmToken: staleTok,
				now
			});
			expect(stale.ok).toBe(false);
			expect(sentPayloads).toHaveLength(0);

			// 3. Mismatched itemId, confirm kind, or optionIndex -> 0 sends
			const otherKind: SensitiveConfirmKind = kind === 'deploy' ? 'money' : 'deploy';
			for (const badTok of [
				issueConfirmToken({ itemId: 'other-ask', confirm: kind, optionIndex: 0, now }),
				issueConfirmToken({ itemId: ask.itemId, confirm: otherKind, optionIndex: 0, now }),
				issueConfirmToken({ itemId: ask.itemId, confirm: kind, optionIndex: 1, now })
			]) {
				const bad = await submitFirstRealPageAnswer({
					ask,
					payload: { option: 0, confirmed: true },
					linked: session,
					pending,
					confirmToken: badTok,
					now
				});
				expect(bad.ok).toBe(false);
				expect(sentPayloads).toHaveLength(0);
			}

			// 4. Fresh valid single-use token -> sends ONCE, returns confirmToken: null (non-replayable)
			const goodTok = issueConfirmToken({ itemId: ask.itemId, confirm: kind, optionIndex: 0, now });
			const ok = await submitFirstRealPageAnswer({
				ask,
				payload: { option: 0, confirmed: true },
				linked: session,
				pending,
				confirmToken: goodTok,
				now
			});
			expect(ok.ok).toBe(true);
			expect(ok.confirmToken).toBeNull();
			expect(sentPayloads).toHaveLength(1);
			expect(sentPayloads[0]).toMatchObject({ option: 1, text: 'Proceed now', confirmed: true });

			// 5. Replaying returned confirmToken (null) -> 0 additional sends
			const replay = await submitFirstRealPageAnswer({
				ask,
				payload: { option: 0, confirmed: true },
				linked: session,
				pending: ok.pending,
				confirmToken: ok.confirmToken,
				now
			});
			expect(replay.ok).toBe(false);
			expect(sentPayloads).toHaveLength(1);
		}
	});

	test('failed-option retry on confirm ask requires a FRESH token and reuses the EXACT same id', async () => {
		const now = 1_700_000_000_000;
		const ask = makeAsk('deploy');
		const { client, sentPayloads } = makeFakeClient([ask], ['unconfirmed', 'sent']);
		const session = createLinkedReadsSession(client);

		const tok1 = issueConfirmToken({ itemId: ask.itemId, confirm: 'deploy', optionIndex: 0, now });
		const first = await submitFirstRealPageAnswer({
			ask,
			payload: { option: 0, confirmed: true },
			linked: session,
			pending: { key: '', id: null },
			confirmToken: tok1,
			now
		});
		expect(first.ok).toBe(false);
		expect(first.status).toBe('unconfirmed');
		expect(first.keepDraft).toBe(true);
		expect(first.confirmToken).toBeNull();
		expect(sentPayloads).toHaveLength(1);

		// Retry without a fresh confirm token is blocked (0 new sends)
		const blockedRetry = await submitFirstRealPageAnswer({
			ask,
			payload: { option: 0, confirmed: true },
			linked: session,
			pending: first.pending,
			confirmToken: first.confirmToken,
			now: now + 1000
		});
		expect(blockedRetry.ok).toBe(false);
		expect(sentPayloads).toHaveLength(1);

		// Retry WITH a fresh confirm token succeeds with the exact same id
		const tok2 = issueConfirmToken({ itemId: ask.itemId, confirm: 'deploy', optionIndex: 0, now: now + 2000 });
		const retryOk = await submitFirstRealPageAnswer({
			ask,
			payload: { option: 0, confirmed: true },
			linked: session,
			pending: first.pending,
			confirmToken: tok2,
			now: now + 2000
		});
		expect(retryOk.ok).toBe(true);
		expect(sentPayloads).toHaveLength(2);
		expect(sentPayloads[1]?.id).toBe(sentPayloads[0]?.id);
	});
});
