import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubNewReminderDialogFormActions from '../../../src/components/planning-collaboration/HubNewReminderDialogFormActions.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubNewReminderDialogFormActions shows its design', () => {
	const example = render(HubNewReminderDialogFormActions, {
		props: { cancelLabel: 'Cancel', addLabel: 'Add reminder' }
	});
	expect(visibleText(example.body)).toBe('Cancel Add reminder');

	const other = render(HubNewReminderDialogFormActions, {
		props: { cancelLabel: 'Dismiss', addLabel: 'Save' }
	});
	expect(visibleText(other.body)).toBe('Dismiss Save');
});
