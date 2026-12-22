import { expect, test } from 'vitest';
import { taskCardView } from '../../../src/components/shared-primitives/TaskBoard.card';

test('a ready task that needs no choice offers Done on the shared card', () => {
	const task = {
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
	const view = taskCardView(task, { onOpen: () => {}, onDone: () => {} });
	expect([view.id, view.title, view.project, view.time, view.status, view.action?.label]).toEqual([
		'real-id',
		'Read & review',
		'Harness',
		'5m',
		'Ready',
		'Done'
	]);
});
