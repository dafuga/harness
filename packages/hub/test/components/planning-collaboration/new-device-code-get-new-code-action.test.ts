import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import NewDeviceCodeGetNewCodeAction from '../../../src/components/planning-collaboration/NewDeviceCodeGetNewCodeAction.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('NewDeviceCodeGetNewCodeAction shows the label it is given', () => {
	const first = render(NewDeviceCodeGetNewCodeAction, { props: { label: 'Get a new code' } });
	const second = render(NewDeviceCodeGetNewCodeAction, {
		props: { label: 'Request another code' }
	});
	expect(visibleText(first.body)).toBe('Get a new code');
	expect(visibleText(second.body)).toBe('Request another code');
});
