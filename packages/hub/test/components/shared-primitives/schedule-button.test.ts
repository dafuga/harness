import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ScheduleButton from '../../../src/components/shared-primitives/ScheduleButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ScheduleButton shows the label it is given as its button text', () => {
	const schedule = render(ScheduleButton, { props: { label: 'Schedule' } });
	expect(visibleText(schedule.body)).toBe('Schedule');

	const other = render(ScheduleButton, { props: { label: 'Run now' } });
	expect(visibleText(other.body)).toBe('Run now');
});
