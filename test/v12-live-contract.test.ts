import { describe, expect, test } from 'vitest';
import {
	buildAnswerChatPayload,
	buildChiefChatPayload,
	classifyLiveUnavailableError,
	emptyLiveBase,
	epochToIso,
	formatLiveStatus,
	formatUnreadableAsksMessage,
	interpretChatReceipt,
	mapLivePageResponse
} from '../packages/hub/src/lib/preview/v12LiveContract';
import { homeChatInput } from '../packages/reports/src/lib/projects-sessions/hub-home/homeChatInput';

describe('v12LiveContract', () => {
	test('buildChiefChatPayload and buildAnswerChatPayload pass real homeChatInput Zod schema', () => {
		const cosPayload = buildChiefChatPayload('Check release status');
		expect(cosPayload).not.toBeNull();
		expect(homeChatInput.safeParse(cosPayload).success).toBe(true);

		const ask = {
			agentId: 'agent-1',
			itemId: 'item-42',
			question: 'Approve the release plan?',
			confirm: 'deploy',
			options: [{ label: 'Approve plan' }, { label: 'Ask for changes' }]
		};
		const ansPayload = buildAnswerChatPayload(ask, 0, true);
		expect(ansPayload).not.toBeNull();
		expect(ansPayload?.option).toBe(1);
		expect(ansPayload?.confirmed).toBe(true);
		expect(homeChatInput.safeParse(ansPayload).success).toBe(true);

		// Missing required fields returns null instead of sending a 400 payload
		expect(buildAnswerChatPayload({ itemId: 'item-42' }, 0)).toBeNull();
		expect(buildChiefChatPayload('   ')).toBeNull();
	});

	test('mapLivePageResponse starts from emptyLiveBase and converts epoch ms to ISO', () => {
		const sampleNeedsYou = {
			ask: { itemId: 'sample-ask', title: 'Sample Question', question: 'Sample?' },
			__sampleAsksById: { 'sample-ask': {} }
		};
		expect(emptyLiveBase(sampleNeedsYou)).toEqual({ ask: null });

		// NeedsYouAnswer: missing itemId -> ask: null (never sample!)
		const notFound = mapLivePageResponse(
			'NeedsYouAnswer',
			{ asks: [{ itemId: 'other-1', agentId: 'a1', title: 'Other', question: 'Q?', updatedAt: 1765699200000 }] },
			sampleNeedsYou,
			{ itemId: 'missing-id' },
			'asks'
		);
		expect(notFound.ask).toBeNull();

		// NeedsYouAnswer: matching itemId -> real ask with ISO timestamps
		const found = mapLivePageResponse(
			'NeedsYouAnswer',
			{ asks: [{ itemId: 'real-9', agentId: 'a1', title: 'Real', question: 'Deploy?', updatedAt: 1765699200000 }] },
			sampleNeedsYou,
			{ itemId: 'real-9' },
			'asks'
		);
		expect((found.ask as any)?.title).toBe('Real');
		expect((found.ask as any)?.updatedAt).toBe(epochToIso(1765699200000));
		expect(String((found.ask as any)?.updatedAt)).not.toMatch(/^\d{12,}$/);

		// Reminders: reads liveReminders and converts epoch ms
		const rem = mapLivePageResponse(
			'Reminders',
			{ liveReminders: [{ id: 'r1', title: 'Check build', dueAt: 1765699200000 }] },
			{ reminders: [{ id: 'sample-r', title: 'Sample reminder' }] },
			{},
			'reminders'
		);
		expect((rem.reminders as any[]).length).toBe(1);
		expect((rem.reminders as any[])[0].title).toBe('Check build');
		expect((rem.reminders as any[])[0].dueAt).toBe(epochToIso(1765699200000));

		// TaskDetail: unpacks nested { task, latestNote }
		const td = mapLivePageResponse(
			'TaskDetail',
			{ task: { id: 't1', title: 'Real task', startedAt: 1765699200000 }, latestNote: 'Running checks' },
			{ task: { id: 'sample-t', title: 'Sample task' }, latestNote: 'Sample note' },
			{ id: 't1' }
		);
		expect((td.task as any)?.title).toBe('Real task');
		expect(td.latestNote).toBe('Running checks');

		// Projects empty [] -> real empty array, never sample projects
		const emptyProj = mapLivePageResponse(
			'Projects',
			{ projects: [] },
			{ projects: [{ id: 'reports-portal', name: 'Reports Portal' }] },
			{},
			'projects'
		);
		expect(emptyProj.projects).toEqual([]);
	});

	test('interpretChatReceipt distinguishes queued, sent, refused (even HTTP 200), and unconfirmed', () => {
		expect(interpretChatReceipt(202, { id: '1', status: 'queued' }).label).toBe('Queued');
		expect(interpretChatReceipt(200, { id: '1', status: 'sent' }).label).toBe('Sent');
		const refused200 = interpretChatReceipt(200, { id: '1', status: 'refused', reason: 'Snapshot stale' });
		expect(refused200.state).toBe('refused');
		expect(refused200.label).toBe('Not delivered');
		expect(refused200.detail).toContain('Snapshot stale');

		const outcomeHdr = interpretChatReceipt(200, { id: '1', status: 'refused' }, 'question-closed');
		expect(outcomeHdr.detail).toContain('question-closed');

		const unconf = interpretChatReceipt(200, { id: '1', status: 'unconfirmed' });
		expect(unconf.state).toBe('unconfirmed');
		expect(unconf.label).toBe('Not delivered');

		const err500 = interpretChatReceipt(500, { error: 'DB unavailable' });
		expect(err500.state).toBe('refused');
		expect(err500.detail).not.toMatch(/HTTP\s+\d{3}/i);
		const bare500 = interpretChatReceipt(500, null);
		expect(bare500.detail).not.toMatch(/HTTP\s+\d{3}/i);
		expect(bare500.detail).toContain('service unavailable');
	});

	test('unreadable count formatting for NeedsYouList and NeedsYouAnswer', () => {
		expect(formatUnreadableAsksMessage(0, false)).toBeNull();
		expect(formatUnreadableAsksMessage(1, false)).toBe('1 question cannot be shown here.');
		expect(formatUnreadableAsksMessage(3, false)).toBe('3 questions cannot be shown here.');
		expect(formatUnreadableAsksMessage(1, true)).toBe('This question cannot be shown here.');
		const listRes = mapLivePageResponse('NeedsYouList', { asks: [], unreadable: 2 }, { asks: [{ id: 's' }] }, {}, 'asks');
		expect(listRes.asks).toEqual([]);
		expect(listRes.unreadable).toBe(2);
		const ansRes = mapLivePageResponse('NeedsYouAnswer', { asks: [], unreadable: 1 }, { ask: { id: 's' } }, { itemId: 'x' }, 'asks');
		expect(ansRes.ask).toBeNull();
		expect(ansRes.unreadable).toBe(1);
	});

	test('formatLiveStatus maps known and unknown status tokens without underscores', () => {
		expect(formatLiveStatus('in_progress')).toBe('In progress');
		expect(formatLiveStatus('needs-you')).toBe('Needs you');
		expect(formatLiveStatus('past_due')).toBe('Past due');
		expect(formatLiveStatus('custom_wait_state')).toBe('Custom wait state');
		const mapped = mapLivePageResponse('Tasks', { tasks: [{ id: 't1', title: 'T', status: 'in_progress' }] }, { tasks: [] }, {}, 'tasks');
		expect((mapped.tasks as any[])[0].status).toBe('In progress');
	});

	test('classifyLiveUnavailableError distinguishes missing live bindings and disabled collaboration', () => {
		expect(classifyLiveUnavailableError(500, '{"error":"D1_ERROR: no such table: hub_tasks"}', false)).toBe('Live data is not connected here yet');
		expect(classifyLiveUnavailableError(403, '{"error":"owner-only"}', false)).toBe('Live data is not connected here yet');
		expect(classifyLiveUnavailableError(503, '{"error":"CACHE binding missing"}', false)).toBe('Live data is not connected here yet');
		expect(classifyLiveUnavailableError(503, '{"error":"collaboration-disabled"}', true)).toBe('Projects are not connected here');
		expect(classifyLiveUnavailableError(500, '{"error":"transient"}', false)).toBeNull();
	});
});
