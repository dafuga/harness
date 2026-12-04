import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubTasksNewTaskButton from '../../../src/components/planning-collaboration/HubTasksNewTaskButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubTasksNewTaskButton shows the label it is given', () => {
	const first = render(HubTasksNewTaskButton, { props: { label: 'New task' } });
	expect(visibleText(first.body)).toBe('New task');

	const second = render(HubTasksNewTaskButton, { props: { label: 'Create task' } });
	expect(visibleText(second.body)).toBe('Create task');
});
