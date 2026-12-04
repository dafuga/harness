import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubNotificationSettingsDialogTurnOffOnThisDeviceAction from '../../../src/components/planning-collaboration/HubNotificationSettingsDialogTurnOffOnThisDeviceAction.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubNotificationSettingsDialogTurnOffOnThisDeviceAction shows its design', () => {
	const { body } = render(HubNotificationSettingsDialogTurnOffOnThisDeviceAction, {
		props: { label: 'Turn off on this device' }
	});
	expect(visibleText(body)).toBe('Turn off on this device');
});

test('HubNotificationSettingsDialogTurnOffOnThisDeviceAction takes its label from props', () => {
	const { body } = render(HubNotificationSettingsDialogTurnOffOnThisDeviceAction, {
		props: { label: 'Stop alerts on this device' }
	});
	expect(visibleText(body)).toBe('Stop alerts on this device');
});
