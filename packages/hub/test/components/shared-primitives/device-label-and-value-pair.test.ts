import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DeviceLabelAndValuePair from '../../../src/components/shared-primitives/DeviceLabelAndValuePair.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('DeviceLabelAndValuePair shows the design label and device value', () => {
	const { body } = render(DeviceLabelAndValuePair, {
		props: { label: 'This device', value: 'harbor-mbp-2 (MacBook Pro, macOS)' }
	});
	expect(visibleText(body)).toBe('This device harbor-mbp-2 (MacBook Pro, macOS)');
});

test('DeviceLabelAndValuePair shows other label and value props', () => {
	const { body } = render(DeviceLabelAndValuePair, {
		props: { label: 'Requesting device', value: 'studio-mac (Mac mini, macOS)' }
	});
	expect(visibleText(body)).toBe('Requesting device studio-mac (Mac mini, macOS)');
});
