import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import LabelValuePair from '../../../src/components/shared-primitives/LabelValuePair.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('the inline variant shows the new device label and its value on one line', () => {
	const device = render(LabelValuePair, {
		props: { label: 'This device', value: 'harbor-mbp-2 (MacBook Pro, macOS)', variant: 'inline' }
	});
	expect(visibleText(device.body)).toBe('This device harbor-mbp-2 (MacBook Pro, macOS)');
	expect(device.body).toContain('data-variant="inline"');
});

test('the inline variant takes its label and value from its props', () => {
	const session = render(LabelValuePair, {
		props: { label: 'Session for', value: 'Harness UI Work', variant: 'inline' }
	});
	expect(visibleText(session.body)).toBe('Session for Harness UI Work');
});
