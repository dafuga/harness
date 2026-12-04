import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DialogFrame from '../../../src/components/shared-primitives/DialogFrame.svelte';
import { examples } from '../../../src/components/shared-primitives/DialogFrame.examples';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('DialogFrame shows the Browser viewer example in its docked header', () => {
	const { body } = render(DialogFrame, { props: examples.HubBrowserViewerDialog });
	expect(visibleText(body)).toBe('Browser viewer');
	expect(body).toContain('data-variant="hubBrowserViewerDialog"');
	expect(body).toContain('data-variant="docked"');
});

test('DialogFrame keeps the docked close action of the Browser viewer example', () => {
	const { body } = render(DialogFrame, { props: examples.HubBrowserViewerDialog });
	expect(body).toContain('aria-label="Close"');
});
