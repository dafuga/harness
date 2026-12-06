import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ReminderRow from '../../../src/components/shared-primitives/ReminderRow.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ReminderRow shows the title, due label and source of the design example', () => {
	const { body } = render(ReminderRow, {
		props: {
			title: 'Run the weekly approvals',
			due: 'Due now',
			meta: 'Atlas · Weekly',
			doneLabel: 'Mark done',
			snoozeLabel: 'Snooze'
		}
	});
	expect(visibleText(body)).toBe('Run the weekly approvals Due now Atlas · Weekly');
});

test('ReminderRow shows other props without fixed content', () => {
	const { body } = render(ReminderRow, {
		props: {
			title: 'Pay the car tax',
			due: 'Today 18:00',
			meta: 'Cedar',
			doneLabel: 'Mark done',
			snoozeLabel: 'Snooze'
		}
	});
	expect(visibleText(body)).toBe('Pay the car tax Today 18:00 Cedar');
});
