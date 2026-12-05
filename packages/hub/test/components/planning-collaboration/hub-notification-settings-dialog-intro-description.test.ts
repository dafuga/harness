import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubNotificationSettingsDialogIntroDescription from '../../../src/components/planning-collaboration/HubNotificationSettingsDialogIntroDescription.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubNotificationSettingsDialogIntroDescription shows its design', () => {
	const design = {
		text: 'One notification covers every open decision. It is sent when a new one appears, then every 15 minutes while any stays open.'
	};
	const { body } = render(HubNotificationSettingsDialogIntroDescription, { props: design });
	expect(visibleText(body)).toBe(design.text);
});

test('HubNotificationSettingsDialogIntroDescription shows whatever text it is given', () => {
	const other = { text: 'Alerts repeat every 30 minutes while a decision stays open.' };
	const { body } = render(HubNotificationSettingsDialogIntroDescription, { props: other });
	expect(visibleText(body)).toBe(other.text);
});
