import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import NewDeviceCodeRequestingDevice from '../../../src/components/planning-collaboration/NewDeviceCodeRequestingDevice.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('NewDeviceCodeRequestingDevice shows the requesting device label and name', () => {
	const { body } = render(NewDeviceCodeRequestingDevice, {
		props: { deviceLabel: 'This device', deviceName: 'harbor-mbp-2 (MacBook Pro, macOS)' }
	});
	expect(visibleText(body)).toBe('This device harbor-mbp-2 (MacBook Pro, macOS)');
});

test('NewDeviceCodeRequestingDevice takes its label and name from props', () => {
	const { body } = render(NewDeviceCodeRequestingDevice, {
		props: { deviceLabel: 'Requesting device', deviceName: 'test-laptop-7 (Linux)' }
	});
	expect(visibleText(body)).toBe('Requesting device test-laptop-7 (Linux)');
});
