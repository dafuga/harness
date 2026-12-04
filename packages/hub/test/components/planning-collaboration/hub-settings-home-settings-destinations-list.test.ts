import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubSettingsHomeSettingsDestinationsList, {
	example
} from '../../../src/components/planning-collaboration/HubSettingsHomeSettingsDestinationsList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubSettingsHomeSettingsDestinationsList shows its design', () => {
	const { body } = render(HubSettingsHomeSettingsDestinationsList, { props: example });
	// LabelValuePair writes each caption before its title in the DOM; CSS column-reverse shows the title first.
	expect(visibleText(body)).toBe(
		'Projects 3 paired Devices 2 requests waiting Vault Needs you inbox Plans and schedule Agent settings 3 designs Design options Download apps'
	);
});

test('HubSettingsHomeSettingsDestinationsList renders caller-supplied rows in order', () => {
	const { body } = render(HubSettingsHomeSettingsDestinationsList, {
		props: {
			rows: [
				{ label: 'Alpha', caption: '1 item', href: '#alpha' },
				{ label: 'Beta', href: '#beta' }
			]
		}
	});
	expect(visibleText(body)).toBe('1 item Alpha Beta');
});
