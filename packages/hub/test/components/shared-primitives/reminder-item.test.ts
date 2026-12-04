import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ReminderItem from '../../../src/components/shared-primitives/ReminderItem.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ReminderItem shows its title, timing and source from caller props', () => {
	const design = {
		title: 'Run the weekly approvals',
		href: '/reminders/weekly-approvals',
		timing: 'Due now',
		source: 'Atlas · Weekly'
	};
	const { body } = render(ReminderItem, { props: design });
	expect(visibleText(body)).toBe('Run the weekly approvals Due now Atlas · Weekly');
});

test('ReminderItem renders a different reminder from different caller props', () => {
	const other = {
		title: 'Pay the car tax',
		href: '/reminders/car-tax',
		timing: 'Today 18:00',
		source: 'Car'
	};
	const { body } = render(ReminderItem, { props: other });
	expect(visibleText(body)).toBe('Pay the car tax Today 18:00 Car');
});
