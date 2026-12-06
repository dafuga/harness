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

test('ReminderList shows the seven Work reminders of the design', () => {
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

test('ReminderList shows two phone rows and the Show more control', () => {
	const { body } = render(ReminderList, {
		props: {
			rows: [
				{
					title: 'Pay the Birch invoice',
					due: 'Due now',
					meta: 'Birch · Monthly',
					tone: 'warning',
					doneLabel: 'Mark done',
					snoozeLabel: 'Snooze'
				},
				{
					title: 'Book the Cedar review',
					due: 'Mon 7 Dec',
					meta: 'Cedar',
					tone: 'grey',
					doneLabel: 'Mark done',
					snoozeLabel: 'Snooze'
				}
			],
			moreLabel: 'Show 3 more'
		}
	});
	expect(visibleText(body)).toBe(
		'Pay the Birch invoice Due now Birch · Monthly Book the Cedar review Mon 7 Dec Cedar Show 3 more'
	);
});
