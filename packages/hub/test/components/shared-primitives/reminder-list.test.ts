import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ReminderList, {
	example
} from '../../../src/components/shared-primitives/ReminderList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ReminderList shows each entry of the Work group in order', () => {
	const { body } = render(ReminderList, { props: example });
	expect(visibleText(body)).toBe(
		[
			'Run the weekly approvals Due now Atlas · Weekly',
			'Check the Birch payment balance Due now Birch · Daily',
			'Renew the Cedar test build Today 18:00 Cedar',
			'Review the Delta store listing Tomorrow 09:00 Delta',
			'Send the Atlas invoice Wed 2 Dec Atlas · Monthly',
			'Rotate the Birch signing key Fri 4 Dec Birch · Due Mon 7 Dec',
			'Plan the Cedar January release Mon 7 Dec Cedar'
		].join(' ')
	);
});

test('ReminderList shows a different set of entries from its props', () => {
	const { body } = render(ReminderList, {
		props: {
			items: [
				{
					title: 'Pay the Lark invoice',
					href: '/reminders/lark',
					timing: 'Today 17:30',
					source: 'Lark'
				},
				{
					title: 'Book the Oak review',
					href: '/reminders/oak',
					timing: 'Fri 11 Dec',
					source: 'Oak · Monthly'
				}
			]
		}
	});
	expect(visibleText(body)).toBe(
		'Pay the Lark invoice Today 17:30 Lark Book the Oak review Fri 11 Dec Oak · Monthly'
	);
	expect(body).toContain('data-tone="soon"');
	expect(body).toContain('data-tone="later"');
});
