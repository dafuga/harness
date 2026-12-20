import { expect, test } from 'vitest';
import type { HomePastDue } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { projectTaskBoard, resolveTaskDetail } from '../../../src/lib/factories/TasksFactory';

const NOW = Date.parse('2026-12-18T12:00:00.000Z');

function pastDueItem(id: string): HomePastDue {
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
		reason: 'running reason'
	};
}

test('scope, acknowledged changes and selection use one task projection on phone and desktop', () => {
	const input = {
		openAsks: [],
		pastDue: [pastDueItem('first'), pastDueItem('second')],
		schedule: null,
		now: NOW
	};
	const state = { answeredIds: [], doneIds: ['first'], localReplies: {} };
	const tasks = projectTaskBoard(input, state);
	expect(tasks.map((task) => task.id)).toEqual(['second']);
	const selection = { tasks, selectedId: 'first', desktopSplit: true, scope: 'work' as const };
	expect(resolveTaskDetail(selection).selectedTask).toBe(tasks[0]);
	expect(resolveTaskDetail({ ...selection, desktopSplit: false }).selectedTask).toBeNull();
	expect(resolveTaskDetail({ ...selection, selectedId: 'second', scope: 'personal' })).toEqual({
		visibleTasks: [],
		selectedTask: null,
		selectedIndex: -1
	});
});
