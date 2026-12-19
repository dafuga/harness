import { expect, test } from 'vitest';
import type { HomePastDue } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { canShowTaskDone } from '../../../src/built/components/tasks-duet/duetTasks.types';
import { builtTasksDuetView } from '../../../src/components/projects-sessions/builtTasksDuetView';

const NOW = Date.parse('2026-12-18T12:00:00.000Z');

function pastDueItem(
	id: string,
	state: HomePastDue['state'],
	agent: string | null = 'harness'
): HomePastDue {
	return {
		id,
		title: `Task ${id}`,
		at: '2026-12-18T11:50:00.000Z',
		agent,
		machine: agent ? 'mac' : null,
		source: 'tracker',
		recurring: false,
		paused: false,
		state,
		reason: `${state} reason`
	};
}

test('builtTasksDuetView maps live asks, active pastDue, and scheduled runs in Duet priority order', () => {
	const tasks = builtTasksDuetView({
		now: NOW,
		openAsks: [
			{
				itemId: 'ask-1',
				agentId: 'harness',
				agentName: 'Harness',
				title: 'Approve Duet rollout',
				question: 'Ship on both mobile and desktop?',
				since: '2026-12-18T11:55:00.000Z',
				options: [{ label: 'Yes, both', effect: 'Enables mobile and desktop', recommended: true }]
			}
		],
		pastDue: [pastDueItem('run-1', 'running')],
		schedule: [
			{
				id: 'sched-1',
				title: 'Nightly check',
				at: '2026-12-18T14:00:00.000Z',
				agent: 'harness',
				machine: 'mac',
				source: 'tracker',
				recurring: true,
				paused: false
			}
		]
	});

	expect(tasks.map((t) => [t.id, t.section, t.state])).toEqual([
		['ask-1', 'important', 'needs-input'],
		['run-1', 'important', 'working'],
		['sched-1', 'scheduled', 'scheduled']
	]);
	expect(tasks[0].options?.[0]).toMatchObject({ label: 'Yes, both', recommended: true });
});

test('builtTasksDuetView enables Done only on user-actionable tasks, never on To do, Blocked, In progress, or agent-run work', () => {
	const tasks = builtTasksDuetView({
		now: NOW,
		openAsks: [
			{
				itemId: 'ask-choices',
				agentId: 'harness',
				agentName: 'Harness',
				title: 'Pick deploy target',
				question: 'Deploy to staging?',
				since: '2026-12-18T11:55:00.000Z',
				options: [{ label: 'Yes', effect: 'Deploys', recommended: true }]
			},
			{
				itemId: 'ask-manual',
				agentId: 'harness',
				agentName: 'Harness',
				title: 'Confirm Apple sign-in',
				question: 'Tap approve in the app',
				since: '2026-12-18T11:56:00.000Z',
				options: []
			}
		],
		pastDue: [
			pastDueItem('in-progress', 'running'),
			pastDueItem('blocked-item', 'blocked'),
			pastDueItem('todo-queued', 'queued'),
			pastDueItem('agent-due', 'due', 'harness'),
			pastDueItem('daniel-due', 'due', 'Daniel')
		],
		schedule: [
			{
				id: 'sched-agent',
				title: 'Nightly run',
				at: '2026-12-18T15:00:00.000Z',
				agent: 'harness',
				machine: 'mac',
				source: 'tracker',
				recurring: true,
				paused: false
			}
		]
	});

	const byId = new Map(tasks.map((t) => [t.id, t]));
	expect(tasks.filter((t) => canShowTaskDone(t)).map((t) => t.id)).toEqual([
		'ask-manual',
		'daniel-due'
	]);
	expect([
		byId.get('todo-queued')!.state,
		byId.get('blocked-item')!.state,
		byId.get('in-progress')!.state,
		byId.get('daniel-due')!.state
	]).toEqual(['waiting', 'waiting', 'working', 'ready']);
});
