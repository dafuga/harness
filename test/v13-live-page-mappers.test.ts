import { describe, expect, test } from 'vitest';
import {
	mapLiveAgentsProps,
	mapLiveChiefMessagesProps,
	mapLiveOpenAskAnswerProps,
	mapLiveOpenAsksListProps,
	mapLivePlansProps,
	mapLiveRemindersProps,
	mapLiveTaskDetailProps,
	resolveProjectDetailOwner
} from '../packages/hub/src/lib/preview/v13LivePageMappers';

describe('v13LivePageMappers (Wave 2 second batch)', () => {
	test('maps openAsks list and detail cleanly with sampleMode: false', () => {
		const val = {
			asks: [{
				itemId: 'a1', agentId: 'ag1', agentName: 'Builder', title: 'Ship v13',
				question: 'Proceed?', options: [{ label: 'Yes', effect: 'Ships', recommended: true as const }, { label: 'No', effect: 'Holds' }],
				since: '2026-12-14T10:00:00.000Z'
			}],
			total: 1, unreadable: 0, readAt: '2026-12-14T10:05:00.000Z'
		};
		const list = mapLiveOpenAsksListProps(val);
		expect(list.asks[0].id).toBe('a1');
		const detail = mapLiveOpenAskAnswerProps(val, 'a1');
		expect(detail.sampleMode).toBe(false);
		expect(detail.ask?.itemId).toBe('a1');
		expect(mapLiveOpenAskAnswerProps(val, 'missing').ask).toBeNull();
	});

	test('maps TaskDetail (populated and null) without underscores', () => {
		const pop = mapLiveTaskDetailProps({
			task: {
				card: { id: 't1', title: 'Wire device reads', project: 'Hub', state: 'in_progress', now: 'Testing mappers', owner: 'Builder', computer: 'StudioMac-M3', updatedAt: '2026-12-14T10:00:00.000Z' },
				notes: [{ text: 'Passed unit tests', author: 'Builder', time: '2026-12-14T10:02:00.000Z' }],
				ask: null
			},
			readAt: '2026-12-14T10:05:00.000Z',
			changedAt: '2026-12-14T10:02:00.000Z'
		});
		expect(pop.status).toBe('In progress');
		expect(pop.latestNote?.text).toBe('Passed unit tests');

		const missing = mapLiveTaskDetailProps({ task: null, readAt: '2026-12-14T10:05:00.000Z', changedAt: '2026-12-14T10:05:00.000Z' });
		expect(missing.task).toBeNull();
	});

	test('maps Agents (formats Needs-You -> Needs you, preserves exact machine capitals), Reminders, Plans, and Chief messages', () => {
		const agents = mapLiveAgentsProps({
			agents: [{ id: 'ag1', name: 'Builder', state: 'needs-you', machine: 'StudioMac-M3', task: 'Ship' }],
			total: 1, readAt: '2026-12-14T10:05:00.000Z', changedAt: '2026-12-14T10:05:00.000Z', unreadable: 0
		});
		expect(agents.agents[0].state).toBe('Needs you');
		expect(agents.agents[0].machine).toBe('StudioMac-M3');

		const reminders = mapLiveRemindersProps({
			reminders: [{ itemId: 'r1', title: 'Check build', at: '2026-12-14T11:00:00.000Z', allDay: false }],
			total: 1, readAt: '2026-12-14T10:05:00.000Z', changedAt: '2026-12-14T10:05:00.000Z', unreadable: 0
		});
		expect(reminders.reminders[0].dueAt).toBe('2026-12-14T11:00:00.000Z');

		const plans = mapLivePlansProps({
			plans: [{ id: 'p1', title: 'Wave 2', state: 'in_progress', total: 5, done: 2 }],
			total: 1, readAt: '2026-12-14T10:05:00.000Z', changedAt: '2026-12-14T10:05:00.000Z', unreadable: 0
		});
		expect(plans.plans[0].status).toBe('In progress');
		expect(plans.plans[0].doneSteps).toBe(2);

		const chat = mapLiveChiefMessagesProps({
			messages: [{ id: 'm1', text: 'Status?', time: '2026-12-14T10:00:00.000Z' }, { id: 'm2', replyTo: 'm1', text: 'Green', time: '2026-12-14T10:01:00.000Z' }],
			readAt: '2026-12-14T10:05:00.000Z', changedAt: '2026-12-14T10:01:00.000Z', unreadable: 0
		});
		expect(chat.messages[0].role).toBe('user');
		expect(chat.messages[1].role).toBe('assistant');
		expect(chat.messages[1].author).toBe('Chief of Staff');
	});

	test('resolveProjectDetailOwner never exposes a raw owner id', () => {
		expect(resolveProjectDetailOwner({ ownerName: 'Sam Example', ownerId: 'usr_123', signedInActorId: 'usr_123' })).toBe('Sam Example');
		expect(resolveProjectDetailOwner({ ownerName: null, ownerId: 'usr_123', signedInActorId: 'usr_123' })).toBe('You');
		expect(resolveProjectDetailOwner({ ownerName: '', ownerId: 'usr_999', signedInActorId: 'usr_123' })).toBeNull();
	});
});
