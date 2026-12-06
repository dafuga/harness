import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubRemindersWorkRemindersSection, {
	example
} from '../../../src/components/planning-collaboration/HubRemindersWorkRemindersSection.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubRemindersWorkRemindersSection shows its design', () => {
	const { body } = render(HubRemindersWorkRemindersSection, { props: example });
	expect(visibleText(body)).toBe(
		'Work 7 · 2 due now ' +
			'Run the weekly approvals Due now Atlas · Weekly ' +
			'Check the Birch payment balance Due now Birch · Daily ' +
			'Renew the Cedar test build Today 18:00 Cedar ' +
			'Review the Delta store listing Tomorrow 09:00 Delta ' +
			'Send the Atlas invoice Wed 2 Dec Atlas · Monthly ' +
			'Rotate the Birch signing key Fri 4 Dec Birch · Due Mon 7 Dec ' +
			'Plan the Cedar January release Mon 7 Dec Cedar ' +
			'Show 3 more'
	);
});

test('HubRemindersWorkRemindersSection names each row control after its prop', () => {
	const { body } = render(HubRemindersWorkRemindersSection, { props: example });
	const count = (label: string) => body.split(`aria-label="${label}"`).length - 1;
	expect(count('Mark done')).toBe(example.rows.length);
	expect(count('Snooze')).toBe(example.rows.length);
});

test('HubRemindersWorkRemindersSection takes its text from props', () => {
	const { body } = render(HubRemindersWorkRemindersSection, {
		props: {
			label: 'Personal',
			count: '2 · 1 due now',
			moreLabel: 'Show 1 more',
			rows: [
				{
					title: 'Water the plants',
					due: 'Due now',
					meta: 'Home',
					tone: 'warning',
					doneLabel: 'Mark done',
					snoozeLabel: 'Snooze'
				},
				{
					title: 'Book the dentist',
					due: 'Thu 10 Dec',
					meta: 'Health · Yearly',
					tone: 'grey',
					doneLabel: 'Mark done',
					snoozeLabel: 'Snooze'
				}
			]
		}
	});
	expect(visibleText(body)).toBe(
		'Personal 2 · 1 due now ' +
			'Water the plants Due now Home ' +
			'Book the dentist Thu 10 Dec Health · Yearly ' +
			'Show 1 more'
	);
});
