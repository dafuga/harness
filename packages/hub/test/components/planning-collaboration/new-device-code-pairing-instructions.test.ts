import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import NewDeviceCodePairingInstructions, {
	example
} from '../../../src/components/planning-collaboration/NewDeviceCodePairingInstructions.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('NewDeviceCodePairingInstructions shows its design', () => {
	const { body } = render(NewDeviceCodePairingInstructions, { props: example });
	expect(visibleText(body)).toBe(
		'Open Harness on a device you already use; it will ask you to type this code.'
	);
});

test('NewDeviceCodePairingInstructions shows other supplied text', () => {
	const { body } = render(NewDeviceCodePairingInstructions, {
		props: { text: 'Open Harness on your Mac and enter the code shown here.' }
	});
	expect(visibleText(body)).toBe('Open Harness on your Mac and enter the code shown here.');
});
