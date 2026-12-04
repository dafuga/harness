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

test('DialogFrame draws no text for the New device access example', () => {
	const { body } = render(DialogFrame, { props: examples.NewDeviceAccessDialog });
	expect(body).toContain('data-variant="newDeviceAccessDialog"');
	expect(visibleText(body)).toBe('');
});

test('DialogFrame draws a header only when the New device access frame is given one', () => {
	const { body } = render(DialogFrame, {
		props: { title: 'Add a device', variant: 'newDeviceAccessDialog' }
	});
	expect(visibleText(body)).toBe('Add a device');
});
