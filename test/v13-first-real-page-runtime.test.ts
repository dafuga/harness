import { describe, expect, test } from 'vitest';
import { createLinkedReadsSession, type LinkedBatchClient } from '../packages/hub/src/lib/preview/v13LinkedSession';
import {
	CONFIRM_TYPED_BLOCKED_MESSAGE,
	issueConfirmToken,
	readFirstRealPageLive,
	resolvePreviewDataMode,
	shouldShowConfirmTypedNotice,
	submitFirstRealPageAnswer,
	typedAnswersForConfirm,
	type PendingAnswerState
} from '../packages/hub/src/lib/preview/v13FirstRealPageRuntime';
import type { HomeOpenAsk, LinkedOpenAsks } from '../packages/hub/src/lib/preview/v13LinkedReadsAdapter';

const ASK_CONFIRM: HomeOpenAsk = {
	itemId: 'ask-deploy',
	agentId: 'agent-1',
	agentName: 'Builder',
	title: 'Deploy production',
	question: 'Deploy release to production?',
	confirm: 'deploy',
	options: [
		{ label: 'Deploy now', effect: 'Publishes release', recommended: true },
		{ label: 'Hold release', effect: 'Keeps current build' }
	],
	since: '2026-12-14T15:00:00.000Z'
};

const ASK_NORMAL: HomeOpenAsk = {
	itemId: 'ask-normal',
	agentId: 'agent-1',
	agentName: 'Builder',
	title: 'Pick cache size',
	question: 'Which cache size should we use?',
	options: [{ label: '15 minutes', effect: 'Faster refresh', recommended: true }],
	since: '2026-12-14T15:00:00.000Z'
};

function makeFakeClient(asks: HomeOpenAsk[], replyStatuses: Array<'sent' | 'refused' | 'unconfirmed'> = ['sent']) {
	const sentPayloads: Array<Record<string, unknown>> = [];
	let sendIdx = 0;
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
			const status = replyStatuses[Math.min(sendIdx, replyStatuses.length - 1)] ?? 'sent';
			sendIdx += 1;
			return { id: String(msg.id), status };
		},
		close: () => {}
	};
	return { client, sentPayloads };
}

describe('v13FirstRealPageRuntime (strict confirm, idempotent retry, mode decision, linked mapping)', () => {
	test('resolvePreviewDataMode: deployed host uses HUB_PREVIEW_DATA_MODE only; ?data=live works only on localhost', () => {
		expect(resolvePreviewDataMode({ envMode: 'live', hostname: 'hub-fmpprv.dafuga-harness.pages.dev' })).toBe('live');
		expect(resolvePreviewDataMode({ envMode: undefined, queryMode: 'live', hostname: 'hub-fmpprv.dafuga-harness.pages.dev' })).toBe('sample');
		expect(resolvePreviewDataMode({ envMode: undefined, queryMode: 'live', hostname: '127.0.0.1' })).toBe('live');
		expect(resolvePreviewDataMode({ envMode: 'sample', queryMode: 'live', hostname: '127.0.0.1' })).toBe('sample');
	});

	test('question WITH confirm: payload without confirmed or confirmed:false sends NOTHING; confirmed:true sends exactly once with confirmed:true', async () => {
		const { client, sentPayloads } = makeFakeClient([ASK_CONFIRM], ['sent']);
		const session = createLinkedReadsSession(client);
		const pending: PendingAnswerState = { key: '', id: null };

		const noFlag = await submitFirstRealPageAnswer({ ask: ASK_CONFIRM, payload: { option: 0 }, linked: session, pending });
		expect(noFlag.ok).toBe(false);
		expect(noFlag.status).toBe('confirm-required');
		expect(noFlag.keepDraft).toBe(true);
		expect(sentPayloads).toHaveLength(0);

		const falseFlag = await submitFirstRealPageAnswer({ ask: ASK_CONFIRM, payload: { option: 0, confirmed: false }, linked: session, pending });
		expect(falseFlag.ok).toBe(false);
		expect(falseFlag.status).toBe('confirm-required');
		expect(sentPayloads).toHaveLength(0);

		// Exact accepted NeedsYouAnswer (100240) payload for a tapped option: { itemId, option: 0, confirmed: true } + fresh single-use confirmToken
		const makeTok = (idx: number, label: string) =>
			issueConfirmToken({
				itemId: ASK_CONFIRM.itemId,
				confirm: 'deploy',
				question: ASK_CONFIRM.question,
				version: ASK_CONFIRM.since,
				optionIndex: idx,
				optionLabel: label,
				event: { isTrusted: true, eventPhase: 3 }
			});
		const confirmed = await submitFirstRealPageAnswer({
			ask: ASK_CONFIRM,
			payload: { itemId: ASK_CONFIRM.itemId, option: 0, confirmed: true } as any,
			linked: session,
			pending,
			confirmToken: makeTok(0, 'Deploy now')
		});
		expect(confirmed.ok).toBe(true);
		expect(confirmed.status).toBe('sent');
		expect(sentPayloads).toHaveLength(1);
		// Mac counts from 1 (options[option-1]): first option arrives as option:1 with its own label, not neighbour
		expect(sentPayloads[0]).toMatchObject({ option: 1, text: 'Deploy now', confirmed: true });

		// Option + matching label is still a tap (allowed with fresh token); option + DIFFERENT text on confirm question is refused
		const withMatchingLabel = await submitFirstRealPageAnswer({
			ask: ASK_CONFIRM,
			payload: { option: 1, text: 'Hold release', confirmed: true },
			linked: session,
			pending,
			confirmToken: makeTok(1, 'Hold release')
		});
		expect(withMatchingLabel.ok).toBe(true);
		expect(sentPayloads[1]).toMatchObject({ option: 2, text: 'Hold release', confirmed: true });

		const mismatchedText = await submitFirstRealPageAnswer({
			ask: ASK_CONFIRM,
			payload: { option: 0, text: 'Different custom text', confirmed: true },
			linked: session,
			pending
		});
		expect(mismatchedText.ok).toBe(false);
		expect(mismatchedText.status).toBe('confirm-required');
		expect(sentPayloads).toHaveLength(2);
	});

	test('typedAnswersForConfirm is false: all three confirm kinds (deploy, money, secret) show notice before typing and block typed text', async () => {
		expect(typedAnswersForConfirm).toBe(false);
		expect(shouldShowConfirmTypedNotice('NeedsYouAnswer', true, ASK_NORMAL)).toBeNull();
		expect(shouldShowConfirmTypedNotice('NeedsYouAnswer', false, ASK_CONFIRM)).toBeNull();

		for (const confirmKind of ['deploy', 'money', 'secret'] as const) {
			const ask: HomeOpenAsk = { ...ASK_CONFIRM, itemId: `ask-${confirmKind}`, confirm: confirmKind };
			expect(shouldShowConfirmTypedNotice('NeedsYouAnswer', true, ask)).toBe('Please answer this one on your Mac or phone');
			const { client, sentPayloads } = makeFakeClient([ask], ['sent']);
			const session = createLinkedReadsSession(client);
			const pending: PendingAnswerState = { key: '', id: null };

			const blocked = await submitFirstRealPageAnswer({
				ask,
				payload: { text: `Typed answer for ${confirmKind}`, confirmed: true },
				linked: session,
				pending
			});
			expect(blocked.ok).toBe(false);
			expect(blocked.status).toBe('confirm-required');
			expect(blocked.message).toBe(CONFIRM_TYPED_BLOCKED_MESSAGE);
			expect(blocked.keepDraft).toBe(true);
			expect(sentPayloads).toHaveLength(0);

			const blockedEvenWithLegacyFlag = await submitFirstRealPageAnswer({
				ask,
				payload: { text: `Typed answer for ${confirmKind}`, confirmed: true },
				linked: session,
				pending,
				allowTypedForConfirm: true
			});
			expect(blockedEvenWithLegacyFlag.ok).toBe(false);
			expect(blockedEvenWithLegacyFlag.status).toBe('confirm-required');
			expect(sentPayloads).toHaveLength(0);
		}
	});

	test('question WITHOUT confirm: sends with NO confirmed field even if caller passes anything else', async () => {
		const { client, sentPayloads } = makeFakeClient([ASK_NORMAL], ['sent']);
		const session = createLinkedReadsSession(client);
		const res = await submitFirstRealPageAnswer({
			ask: ASK_NORMAL,
			payload: { option: 0 },
			linked: session,
			pending: { key: '', id: null }
		});
		expect(res.ok).toBe(true);
		expect(sentPayloads).toHaveLength(1);
		expect('confirmed' in sentPayloads[0]!).toBe(false);
	});

	test('after unconfirmed/failed answer: typed text stays (keepDraft:true) and Try again reuses the EXACT same id', async () => {
		const { client, sentPayloads } = makeFakeClient([ASK_NORMAL], ['unconfirmed', 'sent']);
		const session = createLinkedReadsSession(client);
		const draft = 'Keep 15 minutes for staging';

		const first = await submitFirstRealPageAnswer({
			ask: ASK_NORMAL,
			payload: { text: draft },
			linked: session,
			pending: { key: '', id: null }
		});
		expect(first.ok).toBe(false);
		expect(first.status).toBe('unconfirmed');
		expect(first.keepDraft).toBe(true);
		expect(first.pending.id).toBeTruthy();

		const retry = await submitFirstRealPageAnswer({
			ask: ASK_NORMAL,
			payload: { text: draft },
			linked: session,
			pending: first.pending
		});
		expect(retry.ok).toBe(true);
		expect(retry.status).toBe('sent');
		expect(sentPayloads).toHaveLength(2);
		expect(sentPayloads[1]?.id).toBe(sentPayloads[0]?.id);
		expect(sentPayloads[1]?.text).toBe(draft);
	});

	test('readFirstRealPageLive: NeedsYouList + NeedsYouAnswer map linked data; all other pages return not-connected with null value', async () => {
		const { client } = makeFakeClient([ASK_NORMAL]);
		const session = createLinkedReadsSession(client);

		const listRes = await readFirstRealPageLive({ pageName: 'NeedsYouList', linked: session });
		expect(listRes.status).toBe('ready');
		expect((listRes.value as { asks: HomeOpenAsk[] }).asks).toHaveLength(1);

		const detailRes = await readFirstRealPageLive({ pageName: 'NeedsYouAnswer', itemId: 'ask-normal', linked: session });
		expect(detailRes.status).toBe('ready');
		expect((detailRes.value as { ask: HomeOpenAsk | null }).ask?.itemId).toBe('ask-normal');

		const otherRes = await readFirstRealPageLive({ pageName: 'Tasks', linked: session });
		expect(otherRes.status).toBe('error');
		expect(otherRes.value).toBeNull();
		expect(otherRes.error?.message).toBe('Not connected here yet');
	});
});
