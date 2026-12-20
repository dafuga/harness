import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TaskStepsCard from '../../../../src/built/components/tasks-duet/TaskStepsCard.svelte';
import TaskDetailPane from '../../../../src/built/components/tasks-duet/TaskDetailPane.svelte';
import { duetTasksExample } from '../../../../src/built/components/tasks-duet/duetTasks.examples';
import { buildStepsLookup } from '../../../../src/components/projects-sessions/builtTasksDuetBoard';

test('empty steps omit the card and a pending step alone needs no disclosure', () => {
	expect(render(TaskStepsCard, { props: { steps: [] } }).body).not.toContain('Task steps');
	const steps = [{ id: 'p', label: 'Publish', status: 'pending' as const }];
	const { body } = render(TaskStepsCard, { props: { steps } });
	expect(body).toContain('Publish');
	expect(body).not.toContain('<button');
});

test('all completed steps remain discoverable behind one collapsed control', () => {
	const steps = ['Review', 'Build'].map((label) => ({ id: label, label, status: 'done' as const }));
	const { body } = render(TaskStepsCard, { props: { steps } });
	expect(body).toContain('aria-expanded="false"');
	expect(body).toContain('Show 2 completed steps');
	expect(body).not.toMatch(/Review|Build/);
});

test('plan lookup marks only the first unfinished step current and detail folds completed work', () => {
	const lookup = buildStepsLookup([
		{
			id: 'release',
			title: 'Release',
			state: 'in-progress',
			project: null,
			updatedAt: '2026-12-19T12:00:00Z',
			total: 3,
			done: 1,
			steps: [
				{ id: 'a', title: 'Compile bundle', done: false },
				{ id: 'b', title: 'Review scope', done: true },
				{ id: 'c', title: 'Publish build', done: false }
			]
		}
	]);
	const steps = lookup.get('release');
	expect(steps).toEqual([
		{ id: 'a', label: 'Compile bundle', status: 'current' },
		{ id: 'b', label: 'Review scope', status: 'done' },
		{ id: 'c', label: 'Publish build', status: 'pending' }
	]);
	const task = {
		...duetTasksExample[0],
		steps: steps?.map((step) =>
			step.status === 'current' ? { ...step, detail: 'Compiling routes' } : step
		)
	};
	const { body } = render(TaskDetailPane, { props: { task } });
	expect(body).toContain('Show 1 completed step');
	expect(body).not.toContain('Review scope');
	expect(body).toMatch(
		/data-status="current".*Compile bundle.*Compiling routes.*data-status="pending".*Publish build/s
	);
});

test.each([
	['needs-input', 'Needs input'],
	['ready', 'Ready for you'],
	['working', 'Working'],
	['waiting', 'Blocked'],
	['waiting', 'To do'],
	['scheduled', 'Paused'],
	['scheduled', 'Scheduled'],
	['done', 'Done']
] as const)('task detail retains %s wording %s', (state, stateLabel) => {
	const task = { ...duetTasksExample[0], state, stateLabel };
	const { body } = render(TaskDetailPane, { props: { task } });
	expect(body).toContain(`data-state="${state}">${stateLabel}</strong>`);
});
