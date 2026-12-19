import { render } from 'svelte/server';
import { test, expect } from 'vitest';
import TaskBoard from '../../../src/components/shared-primitives/TaskBoard.svelte';
import { filterTaskBoard } from '../../../src/lib/factories/TasksFactory';
test('TaskBoard renders its supplied data and controls', () => {
	const html = render(TaskBoard, {
		props: { columns: filterTaskBoard([], null, '').columns, onOpen: () => {} }
	}).body;
	for (const expected of [
		'Needs you',
		'To do',
		'In progress',
		'Waiting',
		'Paused',
		'Done',
		'Nothing needs you.'
	])
		expect(html).toContain(expected);
});
