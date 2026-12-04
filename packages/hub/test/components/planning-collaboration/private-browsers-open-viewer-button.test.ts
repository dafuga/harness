import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PrivateBrowsersOpenViewerButton from '../../../src/components/planning-collaboration/PrivateBrowsersOpenViewerButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('PrivateBrowsersOpenViewerButton shows the label it is given', () => {
	const { body } = render(PrivateBrowsersOpenViewerButton, { props: { label: 'Open viewer' } });
	expect(visibleText(body)).toBe('Open viewer');
});

test('PrivateBrowsersOpenViewerButton shows a different label when given other props', () => {
	const { body } = render(PrivateBrowsersOpenViewerButton, {
		props: { label: 'Open session viewer' }
	});
	expect(visibleText(body)).toBe('Open session viewer');
});
