import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubNotificationSettingsDialogSaveAction from '../../../src/components/planning-collaboration/HubNotificationSettingsDialogSaveAction.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubNotificationSettingsDialogSaveAction shows its design', () => {
	const first = render(HubNotificationSettingsDialogSaveAction, { props: { label: 'Save' } });
	expect(visibleText(first.body)).toBe('Save');

	const second = render(HubNotificationSettingsDialogSaveAction, {
		props: { label: 'Save changes' }
	});
	expect(visibleText(second.body)).toBe('Save changes');
});
