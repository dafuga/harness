import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubRemindersRemindersToolbar from '../../../src/components/planning-collaboration/HubRemindersRemindersToolbar.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubRemindersRemindersToolbar shows its design', () => {
	const { body } = render(HubRemindersRemindersToolbar, {
		props: {
			summary: '11 in the next 14 days · 2 due now',
			newReminderLabel: 'New reminder'
		}
	});
	expect(visibleText(body)).toBe('11 in the next 14 days · 2 due now New reminder');
});

test('HubRemindersRemindersToolbar shows the props it is given', () => {
	const { body } = render(HubRemindersRemindersToolbar, {
		props: {
			summary: '3 in the next 7 days · 1 due now',
			newReminderLabel: 'New task',
			chip: { text: '3 need you', tone: 'warning' }
		}
	});
	expect(visibleText(body)).toBe('3 in the next 7 days · 1 due now 3 need you New task');
});
