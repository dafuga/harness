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

test('HubNotificationSettingsDialogSaveAction renders a submit button from its props', () => {
	const first = render(HubNotificationSettingsDialogSaveAction, { props: { label: 'Save' } });
	expect(visibleText(first.body)).toBe('Save');
	const tag = first.body.match(/<button[^>]*>/)?.[0] ?? '';
	expect(tag).toMatch(/\stype="submit"/);
	expect(tag).not.toMatch(/\sdisabled[\s>=]/);
	expect(tag).not.toContain('aria-busy');

	const second = render(HubNotificationSettingsDialogSaveAction, {
		props: { label: 'Save changes', disabled: true, busy: true }
	});
	expect(visibleText(second.body)).toBe('Save changes');
	const busyTag = second.body.match(/<button[^>]*>/)?.[0] ?? '';
	expect(busyTag).toMatch(/\stype="submit"/);
	expect(busyTag).toMatch(/\sdisabled[\s>=]/);
	expect(busyTag).toContain('aria-busy="true"');
});
