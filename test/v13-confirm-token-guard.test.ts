import { describe, expect, test } from 'vitest';
import { createLinkedReadsSession, type LinkedBatchClient } from '../packages/hub/src/lib/preview/v13LinkedSession';
import {
	CONFIRM_TOKEN_TTL_MS,
	issueConfirmToken,
	revokeConfirmToken,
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

const ACTIVE_TRUSTED_EVENT = { isTrusted: true, eventPhase: 3 } as const;

function tokenFor(ask: HomeOpenAsk, optionIndex: number, now: number) {
	return issueConfirmToken({
		itemId: ask.itemId,
		confirm: ask.confirm as SensitiveConfirmKind,
		question: ask.question,
		version: ask.since,
		optionIndex,
		optionLabel: ask.options[optionIndex]?.label ?? '',
		now,
		event: ACTIVE_TRUSTED_EVENT
	});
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

describe('v13ConfirmToken guard (synchronous single-use consumption, full ask+option binding, no typed bypass)', () => {
	test('rejects missing, stale, revoked, replayed (same object!), mismatched question/version/label, and typed bypass across deploy/money/secret', async () => {
		const now = 1_700_000_000_000;
		for (const kind of ['deploy', 'money', 'secret'] as const) {
			const ask = makeAsk(kind);
			const { client, sentPayloads } = makeFakeClient([ask], ['sent']);
			const session = createLinkedReadsSession(client);
			const pending: PendingAnswerState = { key: '', id: null };

			// 1. Missing token (even with confirmed:true) -> 0 sends
			const missing = await submitFirstRealPageAnswer({ ask, payload: { option: 0, confirmed: true }, linked: session, pending, confirmToken: null, now });
			expect(missing.ok).toBe(false);
			expect(sentPayloads).toHaveLength(0);

			// 2. Typed sensitive answer is ALWAYS rejected even with allowTypedForConfirm:true + valid token
			const typedBypass = await submitFirstRealPageAnswer({
				ask,
				payload: { text: 'Bypass text', confirmed: true },
				linked: session,
				pending,
				confirmToken: tokenFor(ask, 0, now),
				allowTypedForConfirm: true,
				now
			});
			expect(typedBypass.ok).toBe(false);
			expect(typedBypass.status).toBe('confirm-required');
			expect(sentPayloads).toHaveLength(0);

			// 3. Stale token & revoked token (end-of-dispatch expiry) -> 0 sends
			const staleTok = tokenFor(ask, 0, now - CONFIRM_TOKEN_TTL_MS - 1);
			expect((await submitFirstRealPageAnswer({ ask, payload: { option: 0, confirmed: true }, linked: session, pending, confirmToken: staleTok, now })).ok).toBe(false);
			const revokedTok = tokenFor(ask, 0, now);
			revokeConfirmToken(revokedTok);
			expect((await submitFirstRealPageAnswer({ ask, payload: { option: 0, confirmed: true }, linked: session, pending, confirmToken: revokedTok, now })).ok).toBe(false);
			expect(sentPayloads).toHaveLength(0);

			// 4. Mismatched itemId, confirm kind, question, version (since), optionIndex, or optionLabel -> 0 sends
			const otherKind: SensitiveConfirmKind = kind === 'deploy' ? 'money' : 'deploy';
			const base = { itemId: ask.itemId, confirm: kind, question: ask.question, version: ask.since, optionIndex: 0, optionLabel: 'Proceed now', now, event: ACTIVE_TRUSTED_EVENT };
			for (const badTok of [
				issueConfirmToken({ ...base, itemId: 'other-ask' }),
				issueConfirmToken({ ...base, confirm: otherKind }),
				issueConfirmToken({ ...base, question: 'Changed question text?' }),
				issueConfirmToken({ ...base, version: '2026-12-14T15:99:00.000Z' }),
				issueConfirmToken({ ...base, optionIndex: 1 }),
				issueConfirmToken({ ...base, optionLabel: 'Hold' })
			]) {
				const bad = await submitFirstRealPageAnswer({ ask, payload: { option: 0, confirmed: true }, linked: session, pending, confirmToken: badTok, now });
				expect(bad.ok).toBe(false);
				expect(sentPayloads).toHaveLength(0);
			}

			// 5. Valid single-use token succeeds ONCE; passing the EXACT SAME token object again is synchronously rejected
			const goodTok = tokenFor(ask, 0, now);
			const ok = await submitFirstRealPageAnswer({ ask, payload: { option: 0, confirmed: true }, linked: session, pending, confirmToken: goodTok, now });
			expect(ok.ok).toBe(true);
			expect(sentPayloads).toHaveLength(1);
			expect(sentPayloads[0]).toMatchObject({ option: 1, text: 'Proceed now', confirmed: true });

			const sameObjectReplay = await submitFirstRealPageAnswer({ ask, payload: { option: 0, confirmed: true }, linked: session, pending, confirmToken: goodTok, now });
			expect(sameObjectReplay.ok).toBe(false);
			expect(sentPayloads).toHaveLength(1);
		}
	});

	test('failed-option retry consumes old token, rejects same-object replay, and succeeds with fresh token + exact same id', async () => {
		const now = 1_700_000_000_000;
		const ask = makeAsk('deploy');
		const { client, sentPayloads } = makeFakeClient([ask], ['unconfirmed', 'sent']);
		const session = createLinkedReadsSession(client);

		const tok1 = tokenFor(ask, 0, now);
		const first = await submitFirstRealPageAnswer({ ask, payload: { option: 0, confirmed: true }, linked: session, pending: { key: '', id: null }, confirmToken: tok1, now });
		expect(first.ok).toBe(false);
		expect(first.status).toBe('unconfirmed');
		expect(first.keepDraft).toBe(true);
		expect(sentPayloads).toHaveLength(1);

		// Replaying tok1 directly is rejected synchronously
		const replayed = await submitFirstRealPageAnswer({ ask, payload: { option: 0, confirmed: true }, linked: session, pending: first.pending, confirmToken: tok1, now: now + 500 });
		expect(replayed.ok).toBe(false);
		expect(sentPayloads).toHaveLength(1);

		// Fresh tok2 succeeds with exact same id
		const tok2 = tokenFor(ask, 0, now + 1000);
		const retryOk = await submitFirstRealPageAnswer({ ask, payload: { option: 0, confirmed: true }, linked: session, pending: first.pending, confirmToken: tok2, now: now + 1000 });
		expect(retryOk.ok).toBe(true);
		expect(sentPayloads).toHaveLength(2);
		expect(sentPayloads[1]?.id).toBe(sentPayloads[0]?.id);
	});

	test('positive WeakSet rejects token clones and bound trusted event requires eventPhase !== 0', async () => {
		const now = 1_700_000_000_000;
		const ask = makeAsk('secret');
		const { client, sentPayloads } = makeFakeClient([ask], ['sent']);
		const session = createLinkedReadsSession(client);
		const pending: PendingAnswerState = { key: '', id: null };

		// 1. Shallow clone of a genuine token is rejected by positive WeakSet
		const realTok = tokenFor(ask, 0, now);
		const clonedTok = { ...realTok };
		const cloneRes = await submitFirstRealPageAnswer({ ask, payload: { option: 0, confirmed: true }, linked: session, pending, confirmToken: clonedTok, now });
		expect(cloneRes.ok).toBe(false);
		expect(sentPayloads).toHaveLength(0);
		revokeConfirmToken(realTok);

		// 2. Absent event, untrusted event, or finished event (eventPhase === 0) all fail closed
		const finishedEvent = { isTrusted: true, eventPhase: 0 };
		const untrustedEvent = { isTrusted: false, eventPhase: 3 };
		for (const ev of [undefined as unknown as { isTrusted: boolean; eventPhase: number }, finishedEvent, untrustedEvent]) {
			const tok = issueConfirmToken({
				itemId: ask.itemId, confirm: 'secret', question: ask.question, version: ask.since, optionIndex: 0, optionLabel: 'Proceed now', now, event: ev
			});
			const res = await submitFirstRealPageAnswer({ ask, payload: { option: 0, confirmed: true }, linked: session, pending, confirmToken: tok, now });
			expect(res.ok).toBe(false);
			expect(sentPayloads).toHaveLength(0);
		}

		// 3. Active trusted event (eventPhase !== 0) succeeds once
		const activeEvent = { isTrusted: true, eventPhase: 3 };
		const liveTok = issueConfirmToken({
			itemId: ask.itemId, confirm: 'secret', question: ask.question, version: ask.since, optionIndex: 0, optionLabel: 'Proceed now', now, event: activeEvent
		});
		const ok = await submitFirstRealPageAnswer({ ask, payload: { option: 0, confirmed: true }, linked: session, pending, confirmToken: liveTok, now });
		expect(ok.ok).toBe(true);
		expect(sentPayloads).toHaveLength(1);
	});
});
