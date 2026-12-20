import * as factory from '../../../src/lib/factories/TasksFactory';
import { projectTaskBoard } from '../../../src/lib/factories/TasksFactory';
import type { HubBuiltTasksDuetProps } from '../../../src/components/projects-sessions/builtTasksDuetView.types';
import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import type { HomePastDue } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import HubBuiltTasksDuet from '../../../src/components/projects-sessions/HubBuiltTasksDuet.svelte';
import {
	choiceSnapshot,
	createScopedTask,
	canSendTaskChat,
	buildAddTaskMessage as addWork,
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
	expect(addWork('Check build', 'harness', 'work'), 'Expected scoped task').toMatchObject({
		project: 'harness',
		agentId: 'cos',
		itemId: 'new:work',
		kind: 'task-create',
		text: 'Check build'
	});
	expect(buildDoneMessage(task)).toBeNull();
	expect(buildDoneMessage(task, ask)).toBeNull();
	const send = vi.fn(async (msg) => ({ id: msg.id, status: 'sent' as const }));
	for (const name of ['', 'Personal', 'Unknown', ' Family '])
		expect(addWork('Private', name, 'work')).toBeNull();
	expect(addWork('Private', 'harness', 'all')).toBeNull();
	expect(addWork('Private', 'harness', 'personal')).toBeNull();
	expect(addWork('one\ntwo', 'harness', 'work')).toBeNull();
	const message = addWork('Test', 'harness', 'work')!;
	const outcome = await dispatchTrackerChat({ send, message, doneLabel: 'Sent' });
	expect(outcome).toEqual({ ok: true, notice: 'Sent' });
	expect(send).toHaveBeenCalledTimes(1);
	await checkScopedActions(task);
});

async function checkScopedActions(task: ReturnType<typeof builtTasksDuetView>[number]) {
	const create = vi.fn(async () => true);
	for (const scope of ['personal', 'work'] as const) {
		expect(await createScopedTask(' Check build ', scope, create)).toBe(true);
		expect(create).toHaveBeenLastCalledWith({ text: 'Check build', scope });
	}
	expect(await createScopedTask('Private', 'all', create)).toBe(false);
	expect(await createScopedTask('Private', 'personal', undefined)).toBe(false);
	expect(create).toHaveBeenCalledTimes(2);
	expect(canSendTaskChat(task, [task], 'work')).toBe(true);
	expect(canSendTaskChat(task, [task], 'personal')).toBe(false);
	expect(canSendTaskChat(task, [], 'all')).toBe(false);
	const privateTask = { ...task, scope: 'personal' as const };
	expect(canSendTaskChat(privateTask, [privateTask], 'all')).toBe(false);
}

function mixedSources(): HubBuiltTasksDuetProps {
	const send = vi.fn(async (msg) => ({ id: msg.id, status: 'sent' as const }));
	return {
		openAsks: [
			{
				itemId: 'private-ask',
				agentId: 'personal',
				agentName: 'Home',
				title: 'Private choice',
				question: 'Now?',
				options: [],
				since: '2026-12-18T11:55:00.000Z'
			}
		],
		pastDue: [workRun('work-1'), { ...workRun('private-run'), agent: 'Personal' }],
		schedule: [{ ...workRun('private-job'), agent: 'Family' }],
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
	};
}

test('Home counts only visible open cards once per scope', () => {
	const props = mixedSources();
	expect('openTaskCount' in factory).toBe(true);
	const count = (scope: 'personal' | 'work' | 'both') => factory.openTaskCount({ ...props, scope });
	expect([count('work'), count('personal'), count('both')]).toEqual([1, 1, 2]);
});
test('HubBuiltTasksDuet filters by shell scope when splitWorkPersonal is false', () => {
	const props = mixedSources();
	const html = render(HubBuiltTasksDuet, { props }).body;
	const work = render(HubBuiltTasksDuet, {
		props: { ...props, scope: 'work', splitWorkPersonal: true }
	}).body;
	expect(work).toContain('Task work-1');
	for (const title of ['Task private-run', 'Task private-job', 'Private choice']) {
		expect(work, 'work excludes personal tasks').not.toContain(title);
		expect(html).not.toContain(title);
	}
	expect(work).not.toContain('Call dentist');
	expect(html).not.toContain('New task');
	const pair = props.replyPairs![0];
	const projected = projectTaskBoard(props, {
		answeredIds: ['private-ask'],
		doneIds: ['private-run'],
		localReplies: {
			[pair.task.id]: [
				{ id: 'work', sender: 'user', author: 'You', text: 'Work only', time: 'now' }
			]
		}
	});
	expect(projected.map((t) => t.id).sort()).toEqual(['personal-1']);
	expect(projected.find((t) => t.id === pair.task.id)?.messages?.map((m) => m.text)).not.toContain(
		'Work only'
	);
	const mixed = builtTasksDuetView({
		...props,
		scope: 'work',
		replyPairs: [{ ...pair, area: 'work' }]
	});
	expect(mixed.map((t) => t.id)).toEqual(['work-1']);
	const collision = builtTasksDuetView({ ...props, pastDue: [workRun(pair.task.id)] });
	expect(collision.some((t) => t.id === pair.task.id)).toBe(false);

	expect(html).not.toContain('aria-label="Task scope"');
	expect(html).toContain('Call dentist');
	expect(html).toContain('data-harness-component="tasks-page"');
	expect(html).toContain('Find a task');
	expect(html).not.toContain('Add a task…');
	expect(html).not.toContain('Task work-1');
});

test.each(['queued', 'refused', 'unconfirmed', 'unrelated'] as const)(
	'Tasks never commits a %s receipt',
	async (status) => {
		const message = addWork('Review work', 'harness', 'work')!;
		const send = vi.fn(async () =>
			status === 'unrelated' ? { id: 'other', status: 'sent' as const } : { id: message.id, status }
		);
		const outcome = await dispatchTrackerChat({ send, message, doneLabel: 'Saved' });
		expect(outcome.ok, 'Only a matching final receipt confirms a task').toBe(false);
		expect(outcome.notice).not.toBe('Saved');
		expect(send).toHaveBeenCalledTimes(1);
	}
);
