import { render } from 'svelte/server';
import { test, expect } from 'vitest';
import TasksPage from '../../../src/components/projects-sessions/TasksPage.svelte';
const taskData = {
	id: 'real-id',
	project: 'Harness',
	scope: 'work',
	title: 'Read & review',
	summary: 'Review',
	nextStep: '',
	timeLabel: '5m',
	updatedLabel: '5m',
	state: 'ready',
	stateLabel: 'Ready',
	section: 'important'
} as const;
test('TasksPage renders its supplied data and controls', () => {
	const html = render(TasksPage, { props: { tasks: [taskData] } }).body;
	for (const expected of ['Find a task', 'Harness', '1 open across 1 project', 'Read &amp; review'])
		expect(html).toContain(expected);
});

test('Tasks separates paused from waiting work, filters by project and searches notes', async () => {
	const { filterTaskBoard } = await import('../../../src/lib/factories/TasksFactory');
	const tasks = [
		taskData,
		{ ...taskData, id: 'p', project: 'Two', paused: true, summary: 'Later' },
		{ ...taskData, id: 'w', state: 'waiting' as const, stateLabel: 'Blocked' }
	];
	const all = filterTaskBoard(tasks, null, '');
	expect(all.columns.map((column) => column.tasks.length)).toEqual([1, 0, 0, 1, 1, 0]);
	expect(filterTaskBoard(tasks, 'Harness', 'later').rows).toEqual([]);
	expect(filterTaskBoard(tasks, 'Two', 'LATER').rows).toEqual([tasks[1]]);
	expect(filterTaskBoard([], 'Two', '').summary).toBe('0 open across 0 projects');
});

test('Undo is offered only with an available undo handler', () => {
 const props={tasks:[],undoBanner:{taskId:'t',title:'Finished'}};
 expect(render(TasksPage,{props}).body).not.toContain('>Undo<');
 const html=render(TasksPage,{props:{...props,onUndoDone:()=>{}}}).body;
 expect(html).toContain('data-harness-component="undo-message"');
 expect(html).toContain('Task completed');
 expect(html).toContain('>Undo<');
});
