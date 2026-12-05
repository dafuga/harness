import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ScheduleTaskCard from '../../../src/components/shared-primitives/ScheduleTaskCard.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ScheduleTaskCard shows the nightly backup row of the design', () => {
	const { body } = render(ScheduleTaskCard, {
		props: {
			time: '23:00',
			title: 'Nightly tracker backup',
			subtitle: 'Tracker keeper · the box',
			frequency: 'Daily',
			status: null,
			href: '#scheduled-task'
		}
	});
	expect(visibleText(body)).toBe('23:00 Nightly tracker backup Tracker keeper · the box Daily');
});

test('ScheduleTaskCard shows a status badge in place of the frequency chip', () => {
	const { body } = render(ScheduleTaskCard, {
		props: {
			time: '07:30',
			title: 'Weekly dependency review',
			subtitle: 'Review bot · the repo',
			frequency: 'Weekly',
			status: { text: 'waiting for review', tone: 'warning' },
			href: '#review-task'
		}
	});
	expect(visibleText(body)).toBe(
		'07:30 Weekly dependency review Review bot · the repo waiting for review'
	);
});
