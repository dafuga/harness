import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubWorkDialogShowDoneToggle from '../../../src/components/planning-collaboration/HubWorkDialogShowDoneToggle.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubWorkDialogShowDoneToggle shows its design', () => {
	const { body } = render(HubWorkDialogShowDoneToggle, { props: { text: 'Show done' } });
	expect(visibleText(body)).toBe('Show done');
});

test('HubWorkDialogShowDoneToggle shows the label its caller passes', () => {
	const { body } = render(HubWorkDialogShowDoneToggle, { props: { text: 'Include done' } });
	expect(visibleText(body)).toBe('Include done');
});
