import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TaskList from '../../../src/components/shared-primitives/TaskList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('TaskList shows its design with two day rows', () => {
	const { body } = render(TaskList, {
		props: {
			items: [
				{
					time: '07:30',
					title: 'Morning brief for Daniel',
					subtitle: 'Chief of Staff · primary Mac',
					frequency: 'Every day'
				},
				{
					time: '09:00',
					title: 'Nudge production call test',
					subtitle: 'Grok Bot · the box',
					frequency: 'One-off'
				}
			]
		}
	});
	expect(visibleText(body)).toBe(
		'07:30 Morning brief for Daniel Chief of Staff · primary Mac Every day 09:00 Nudge production call test Grok Bot · the box One-off'
	);
});

test('TaskList shows a single row with other props', () => {
	const { body } = render(TaskList, {
		props: {
			items: [
				{
					time: '23:00',
					title: 'Nightly tracker backup',
					subtitle: 'Tracker keeper · the box',
					frequency: 'Daily'
				}
			]
		}
	});
	expect(visibleText(body)).toBe('23:00 Nightly tracker backup Tracker keeper · the box Daily');
});
