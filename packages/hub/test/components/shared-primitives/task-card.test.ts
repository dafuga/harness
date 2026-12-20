import { render } from 'svelte/server';
import { test, expect } from 'vitest';
import TaskCard from '../../../src/components/shared-primitives/TaskCard.svelte';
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
test('TaskCard renders its supplied data and controls', () => {
	const html = render(TaskCard, {
		props: { task: taskData, onOpen: () => {}, onDone: () => {} }
	}).body;
	for (const expected of ['data-task-id="real-id"', 'Read &amp; review', 'Harness', 'Done'])
		expect(html).toContain(expected);
});
