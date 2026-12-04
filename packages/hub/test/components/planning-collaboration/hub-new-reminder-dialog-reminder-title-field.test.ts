import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubNewReminderDialogReminderTitleField from '../../../src/components/planning-collaboration/HubNewReminderDialogReminderTitleField.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubNewReminderDialogReminderTitleField shows its design', () => {
	const { body } = render(HubNewReminderDialogReminderTitleField, { props: {} as never });
	expect(visibleText(body)).toBe('Scaffold: replace this with the visible text of the design.');
});
