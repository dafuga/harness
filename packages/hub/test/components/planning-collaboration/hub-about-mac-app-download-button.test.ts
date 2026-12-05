import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubAboutMacAppDownloadButton from '../../../src/components/planning-collaboration/HubAboutMacAppDownloadButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubAboutMacAppDownloadButton shows each button label in order from the props it is given', () => {
	const design = render(HubAboutMacAppDownloadButton, {
		props: { buttons: [{ label: 'Mac app coming soon' }, { label: 'Mac app coming soon' }] }
	});
	expect(visibleText(design.body)).toBe('Mac app coming soon Mac app coming soon');

	const other = render(HubAboutMacAppDownloadButton, {
		props: { buttons: [{ label: 'Mac app available' }, { label: 'Download for Mac' }] }
	});
	expect(visibleText(other.body)).toBe('Mac app available Download for Mac');
});
