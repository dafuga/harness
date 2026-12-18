import { expect, test } from 'vitest';
import { builtTasksDuetView } from '../../../src/components/projects-sessions/builtTasksDuetView';

test('builtTasksDuetView maps live asks, active pastDue, and scheduled runs in Duet priority order', () => {
	const now = Date.parse('2026-12-18T12:00:00.000Z');
	const tasks = builtTasksDuetView({
		now,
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
		pastDue: [
			{
				id: 'run-1',
				title: 'Polish Explore screenshots',
				at: '2026-12-18T11:50:00.000Z',
				agent: 'harness',
				machine: 'mac',
				source: 'tracker',
				recurring: false,
				paused: false,
				state: 'running',
				reason: 'Capturing dark viewports'
			}
		],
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
	expect(tasks[0].options?.[0]).toMatchObject({
		label: 'Yes, both',
		recommended: true
	});
});
