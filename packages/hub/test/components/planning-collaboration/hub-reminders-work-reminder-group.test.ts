import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubRemindersWorkReminderGroup, {
	example
} from '../../../src/components/planning-collaboration/HubRemindersWorkReminderGroup.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubRemindersWorkReminderGroup shows its heading count and reminder rows for two sets of props', () => {
	const work = render(HubRemindersWorkReminderGroup, { props: example });
	expect(visibleText(work.body)).toBe(
		'Work 7 · 2 due now Run the weekly approvals Due now Atlas · Weekly Check the Birch payment balance Due now Birch · Daily Renew the Cedar test build Today 18:00 Cedar Review the Delta store listing Tomorrow 09:00 Delta Send the Atlas invoice Wed 2 Dec Atlas · Monthly Rotate the Birch signing key Fri 4 Dec Birch · Due Mon 7 Dec Plan the Cedar January release Mon 7 Dec Cedar'
	);

	const personal = render(HubRemindersWorkReminderGroup, {
		props: {
			name: 'Personal',
			count: '2 · 1 due now',
			items: [
				{
					title: 'Book the dentist',
					href: '/reminders/dentist',
					timing: 'Due now',
					source: 'Home'
				},
				{
					title: 'Pay the gym',
					href: '/reminders/gym',
					timing: 'Tomorrow 08:00',
					source: 'Personal · Monthly'
				}
			]
		}
	});
	expect(visibleText(personal.body)).toBe(
		'Personal 2 · 1 due now Book the dentist Due now Home Pay the gym Tomorrow 08:00 Personal · Monthly'
	);
});
