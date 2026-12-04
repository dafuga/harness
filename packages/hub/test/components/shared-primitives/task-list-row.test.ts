import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TaskListRow from '../../../src/components/shared-primitives/TaskListRow.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('TaskListRow shows the visible text of each design row', () => {
	const first = render(TaskListRow, {
		props: {
			time: '07:30',
			title: 'Morning brief for Daniel',
			subtitle: 'Chief of Staff · primary Mac',
			frequency: 'Every day'
		}
	});
	expect(visibleText(first.body)).toBe(
		'07:30 Morning brief for Daniel Chief of Staff · primary Mac Every day'
	);

	const second = render(TaskListRow, {
		props: {
			time: '23:00',
			title: 'Nightly tracker backup',
			subtitle: 'Tracker keeper · the box',
			frequency: 'Daily'
		}
	});
	expect(visibleText(second.body)).toBe(
		'23:00 Nightly tracker backup Tracker keeper · the box Daily'
	);
});
