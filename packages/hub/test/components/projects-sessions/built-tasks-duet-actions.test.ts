import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import type { HomePastDue } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import HubBuiltTasksDuet from '../../../src/components/projects-sessions/HubBuiltTasksDuet.svelte';
import {
	choiceSnapshot,
	buildAddTaskMessage,
	buildAnswerMessage,
	buildDoneMessage,
	buildReplyMessage,
	dispatchTrackerChat
} from '../../../src/components/projects-sessions/builtTasksDuetActions';
import { builtTasksDuetView } from '../../../src/components/projects-sessions/builtTasksDuetView';

const NOW = Date.parse('2026-12-18T12:00:00.000Z');

function workRun(id: string): HomePastDue {
	return {
		id,
		title: `Task ${id}`,
		at: '2026-12-18T11:50:00.000Z',
		agent: 'harness',
		machine: 'mac',
		source: 'tracker',
		recurring: false,
		paused: false,
		state: 'running',
		reason: 'working'
	};
}

test('builtTasksDuetActions builds real HomeChatInput payloads and dispatches them', async () => {
	const ask = {
		itemId: 'ask-1',
		agentId: 'harness',
		agentName: 'Harness',
		title: 'Ship Hub',
		question: 'Deploy now?',
		since: '2026-12-18T11:55:00.000Z',
		options: [{ label: 'Yes', effect: 'Deploys', recommended: true as const }]
	};
	const snapshot = choiceSnapshot(ask);
	expect(choiceSnapshot({ ...ask })).toBe(snapshot);
	for (const next of [
		undefined,
		{ ...ask, since: 'later' },
		{ ...ask, question: 'Ship a different build?' },
		{ ...ask, options: [{ label: 'Yes', effect: 'Something else' }] },
		{ ...ask, confirm: 'money' as const }
	])
		expect(choiceSnapshot(next)).not.toBe(snapshot);
	const task = builtTasksDuetView({ openAsks: [ask], pastDue: [], schedule: [], now: NOW })[0];

	expect(
		buildAnswerMessage({ task, ask, optionNumber: 1, label: 'Yes', confirmed: true })
	).toMatchObject({
		agentId: 'harness',
		itemId: 'ask-1',
		kind: 'answer',
		question: 'Deploy now?',
		text: 'Yes',
		option: 1,
		confirmed: true
	});
	expect(buildReplyMessage(task, 'Wait 10m', ask)).toMatchObject({
		agentId: 'harness',
		itemId: 'ask-1',
		kind: 'answer',
		text: 'Wait 10m'
	});
	expect(buildAddTaskMessage('Check build')).toMatchObject({
		agentId: 'cos',
		itemId: 'cos',
		kind: 'message',
		text: 'Add task: Check build'
	});
	expect(buildDoneMessage(task)).toBeNull();
	expect(buildDoneMessage(task, ask)).toBeNull();

	const send = vi.fn(async (msg) => ({ id: msg.id, status: 'sent' as const }));
	const outcome = await dispatchTrackerChat({
		send,
		message: buildAddTaskMessage('Test'),
		doneLabel: 'Sent'
	});
	expect(outcome).toEqual({ ok: true, notice: 'Sent' });
	expect(send).toHaveBeenCalledTimes(1);
});

test('HubBuiltTasksDuet filters by shell scope when splitWorkPersonal is false', () => {
	const send = vi.fn(async (msg) => ({ id: msg.id, status: 'sent' as const }));
	const html = render(HubBuiltTasksDuet, {
		props: {
			openAsks: [],
			pastDue: [workRun('work-1')],
			schedule: [],
			replyPairs: [
				{
					area: 'personal',
					task: {
						id: 'personal-1',
						title: 'Call dentist',
						area: 'personal',
						agent: { id: 'p1', label: 'Assistant' },
						editedByUser: false,
						received: { from: 'Clinic', channel: 'sms', at: '10:00', text: 'Confirm slot' },
						history: []
					},
					draft: {
						id: 'd1',
						revision: 1,
						status: 'draft',
						delivery: 'idle',
						receipt: null,
						message: {
							channel: 'sms',
							account: 'your sms',
							to: ['Clinic'],
							cc: [],
							body: 'Confirmed'
						}
					}
				}
			],
			scope: 'personal',
			splitWorkPersonal: false,
			now: NOW,
			send
		}
	}).body;

	expect(html).not.toContain('aria-label="Task scope"');
	expect(html).toContain('Call dentist');
	expect(html).toContain('data-harness-component="tasks-page"');
	expect(html).toContain('Find a task');
	expect(html).toContain('Add a task…');
	expect(html).not.toContain('Task work-1');
});

test.each(['queued', 'refused', 'unconfirmed', 'unrelated'] as const)(
	'Tasks never commits a %s receipt',
	async (status) => {
		const message = buildAddTaskMessage('Review work');
		const send = vi.fn(async () =>
			status === 'unrelated' ? { id: 'other', status: 'sent' as const } : { id: message.id, status }
		);
		const outcome = await dispatchTrackerChat({ send, message, doneLabel: 'Saved' });
		expect(outcome.ok, 'Only a matching final receipt confirms a task').toBe(false);
		expect(outcome.notice).not.toBe('Saved');
		expect(send).toHaveBeenCalledTimes(1);
	}
);
