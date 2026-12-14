import { describe, expect, test } from 'vitest';
import { homeChatInput } from '../packages/reports/src/lib/projects-sessions/hub-home/homeChatInput';
import { buildChiefChatPayload } from '../packages/hub/src/lib/preview/v12LiveContract';
import {
	buildFreeTextAnswerPayload,
	buildLinkedChiefMessagePayload,
	describeLinkedReadState,
	findForbiddenCloudLiveRequests,
	mapLinkedOpenAskDetail,
	mapLinkedOpenAsksList,
	sendLinkedAskAnswer,
	sendLinkedChiefMessage,
	type HomeOpenAsk,
	type LinkedRead,
	type LinkedReadsClient,
	type LinkedOpenAsks
} from '../packages/hub/src/lib/preview/v13LinkedReadsAdapter';

const SAMPLE_ASK: HomeOpenAsk = {
	itemId: 'ask-99',
	agentId: 'agent-1',
	agentName: 'Builder',
	title: 'Approve preview deploy',
	question: 'Ship v13 preview?',
	options: [
		{ label: 'Approve', effect: 'Deploys preview', recommended: true },
		{ label: 'Hold', effect: 'Keeps current preview' }
	],
	confirm: 'deploy',
	since: '2026-12-14T09:50:00.000Z'
};

describe('v13LinkedReadsAdapter (LIVE READS v1)', () => {
	test('maps every LinkedRead error state to its exact user-facing text', () => {
		const expected: Array<[LinkedRead<LinkedOpenAsks>['state'], string, boolean]> = [
			['not-connected', 'Not connected here yet', false],
			['none-linked', 'Link your Mac to see these', false],
			['list-unreadable', 'Your computers could not be checked. Try again.', true],
			['no-answer', 'No linked Mac answered. Try again.', true],
			['update-app', 'Update the Harness app on your Mac', false],
			['update-page', 'Reload this page to get the latest Hub.', false],
			['tracker-unreadable', 'Your Mac could not read the Tracker. Try again.', true]
		];
		for (const [state, message, retryable] of expected) {
			const desc = describeLinkedReadState({ state } as LinkedRead<LinkedOpenAsks>);
			expect(desc).toEqual({ state, message, retryable });
		}
	});

	test('maps openAsks list, partialComputers, unreadable notice, and detail not-found states', () => {
		const partial: LinkedRead<LinkedOpenAsks> = {
			state: 'ready',
			linked: 2,
			answered: 1,
			value: { asks: [SAMPLE_ASK], total: 1, unreadable: 1, readAt: '2026-12-14T09:55:00.000Z' }
		};
		const list = mapLinkedOpenAsksList(partial);
		expect(list.ready).toBe(true);
		expect(list.partialComputers).toBe(true);
		expect(list.unreadableNotice).toBe('1 question could not be shown');

		const found = mapLinkedOpenAskDetail(partial, 'ask-99');
		expect(found.ask?.itemId).toBe('ask-99');
		expect(found.notFoundMessage).toBeNull();

		const missingUnreadable = mapLinkedOpenAskDetail(partial, 'unknown');
		expect(missingUnreadable.ask).toBeNull();
		expect(missingUnreadable.notFoundMessage).toBe('This question cannot be shown here.');

		const closed: LinkedRead<LinkedOpenAsks> = {
			state: 'ready',
			linked: 1,
			answered: 1,
			value: { asks: [], total: 0, unreadable: 0, readAt: '2026-12-14T09:55:00.000Z' }
		};
		expect(mapLinkedOpenAskDetail(closed, 'ask-99').notFoundMessage).toBe('This question is no longer open.');
	});

	test('sendLinkedAskAnswer sends valid HomeChatInput, handles sent/refused/unconfirmed/null, never sends confirmed:false', async () => {
		const sentPayloads: Record<string, unknown>[] = [];
		const makeClient = (reply: { id: string; status: 'sent' | 'refused' | 'unconfirmed' } | null): LinkedReadsClient => ({
			openAsks: async () => ({ state: 'ready', linked: 1, answered: 1, value: { asks: [SAMPLE_ASK], total: 1, unreadable: 0, readAt: '2026-12-14T09:55:00.000Z' } }),
			send: async (msg) => {
				sentPayloads.push(msg);
				return reply ? { ...reply, id: String(msg.id) } : null;
			},
			close: () => {}
		});

		const sent = await sendLinkedAskAnswer(makeClient({ id: 'x', status: 'sent' }), SAMPLE_ASK, { optionIndex: 0, confirmed: true });
		expect(sent.ok).toBe(true);
		expect(sent.status).toBe('sent');
		expect(homeChatInput.safeParse(sentPayloads[0]).success).toBe(true);

		// Free text without option: confirmed omitted (never false), empty/whitespace blocked
		expect(buildFreeTextAnswerPayload(SAMPLE_ASK, '   ', false)).toBeNull();
		const freePayload = buildFreeTextAnswerPayload(SAMPLE_ASK, '  Ship after check  ', false)!;
		expect('confirmed' in freePayload).toBe(false);
		expect('option' in freePayload).toBe(false);
		expect(homeChatInput.safeParse(freePayload).success).toBe(true);

		const notSent = await sendLinkedAskAnswer(makeClient(null), SAMPLE_ASK, { freeText: 'Hold please', confirmed: true });
		expect(notSent.ok).toBe(false);
		expect(notSent.status).toBe('not-sent');
		expect(notSent.keepDraft).toBe(true);

		const unconf = await sendLinkedAskAnswer(makeClient({ id: 'x', status: 'unconfirmed' }), SAMPLE_ASK, { optionIndex: 1 });
		expect(unconf.ok).toBe(false);
		expect(unconf.status).toBe('unconfirmed');
		expect(unconf.keepDraft).toBe(true);

		const refused = await sendLinkedAskAnswer(makeClient({ id: 'x', status: 'refused' }), SAMPLE_ASK, { optionIndex: 1 });
		expect(refused.ok).toBe(false);
		expect(refused.status).toBe('refused');
		expect(refused.keepDraft).toBe(true);

		// Chief of Staff device-connection message MUST include question: null AND itemId: "cos"
		const cosPayload = buildChiefChatPayload('  Status update?  ')!;
		expect('question' in cosPayload).toBe(true);
		expect(cosPayload.question).toBeNull();
		expect(cosPayload.itemId).toBe('cos');
		expect(cosPayload.agentId).toBe('cos');
		expect(homeChatInput.safeParse(cosPayload).success).toBe(true);
	});

	test('sendLinkedChiefMessage sends question: null AND itemId: "cos" over device connection and handles all outcomes', async () => {
		expect(buildLinkedChiefMessagePayload('   ')).toBeNull();
		const payload = buildLinkedChiefMessagePayload('  Check release queue  ', '11111111-1111-4111-8111-111111111111')!;
		expect(payload).toEqual({
			id: '11111111-1111-4111-8111-111111111111',
			agentId: 'cos',
			itemId: 'cos',
			kind: 'message',
			question: null,
			text: 'Check release queue'
		});
		expect(Object.prototype.hasOwnProperty.call(payload, 'question')).toBe(true);
		expect(homeChatInput.safeParse(payload).success).toBe(true);

		// Red check: omitting question fails strict HomeChatInput schema (Mac refuses without question: null)
		const { question: _omitted, ...withoutQuestion } = payload;
		expect(homeChatInput.safeParse(withoutQuestion).success).toBe(false);

		const sentPayloads: Record<string, unknown>[] = [];
		const makeClient = (reply: { id: string; status: 'sent' | 'refused' | 'unconfirmed' } | null): Pick<LinkedReadsClient, 'send'> => ({
			send: async (msg) => {
				sentPayloads.push(msg);
				return reply ? { ...reply, id: String(msg.id) } : null;
			}
		});

		const sent = await sendLinkedChiefMessage(makeClient({ id: 'x', status: 'sent' }), {
			text: 'Status check',
			id: '22222222-2222-4222-8222-222222222222'
		});
		expect(sent).toMatchObject({ ok: true, status: 'sent', id: '22222222-2222-4222-8222-222222222222', keepDraft: false });
		expect(sentPayloads[0]).toMatchObject({ agentId: 'cos', itemId: 'cos', kind: 'message', question: null, text: 'Status check' });

		const unconf = await sendLinkedChiefMessage(makeClient({ id: 'x', status: 'unconfirmed' }), {
			text: 'Retry me',
			id: '33333333-3333-4333-8333-333333333333'
		});
		expect(unconf).toMatchObject({ ok: false, status: 'unconfirmed', id: '33333333-3333-4333-8333-333333333333', keepDraft: true });

		const refused = await sendLinkedChiefMessage(makeClient({ id: 'x', status: 'refused' }), { text: 'Refused test' });
		expect(refused).toMatchObject({ ok: false, status: 'refused', keepDraft: true });

		const notSent = await sendLinkedChiefMessage(makeClient(null), { text: 'Offline test' });
		expect(notSent).toMatchObject({ ok: false, status: 'not-sent', keepDraft: true });
	});

	test('cloud-fallback gate: red test catches /api/hub-home/chat and hub_* APIs; LinkedReadsClient triggers 0 cloud requests', async () => {
		// Red proof: any cloud fallback URL is flagged
		const badUrls = [
			'http://127.0.0.1:8794/api/hub-home/chat',
			'/api/sync/hub-tables',
			'/api/needs-you',
			'/api/tasks?status=open',
			'/api/hub_tasks'
		];
		expect(findForbiddenCloudLiveRequests(badUrls)).toHaveLength(5);

		// Green proof: LinkedReadsClient openAsks + send makes 0 fetch requests to cloud hub_* endpoints
		const recordedFetchUrls: string[] = [];
		const origFetch = globalThis.fetch;
		globalThis.fetch = (async (input: RequestInfo | URL) => {
			recordedFetchUrls.push(String(input));
			return new Response('{}', { status: 200 });
		}) as typeof fetch;
		try {
			const fakeClient: LinkedReadsClient = {
				openAsks: async () => ({ state: 'ready', linked: 1, answered: 1, value: { asks: [SAMPLE_ASK], total: 1, unreadable: 0, readAt: '2026-12-14T09:55:00.000Z' } }),
				send: async (msg) => ({ id: String(msg.id), status: 'sent' }),
				close: () => {}
			};
			await fakeClient.openAsks();
			await sendLinkedAskAnswer(fakeClient, SAMPLE_ASK, { optionIndex: 0, confirmed: true });
			fakeClient.close();
			expect(findForbiddenCloudLiveRequests(recordedFetchUrls)).toEqual([]);
			expect(recordedFetchUrls).toEqual([]);
		} finally {
			globalThis.fetch = origFetch;
		}
	});
});
