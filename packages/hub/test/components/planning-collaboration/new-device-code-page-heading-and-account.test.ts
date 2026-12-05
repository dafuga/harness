import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import NewDeviceCodePageHeadingAndAccount, {
	example
} from '../../../src/components/planning-collaboration/NewDeviceCodePageHeadingAndAccount.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('NewDeviceCodePageHeadingAndAccount shows its design', () => {
	const { body } = render(NewDeviceCodePageHeadingAndAccount, { props: example });
	expect(visibleText(body)).toBe('Enter this code on your iPhone or Mac Personal account');
});

test('NewDeviceCodePageHeadingAndAccount shows other supplied heading and account', () => {
	const { body } = render(NewDeviceCodePageHeadingAndAccount, {
		props: { heading: 'Pair a second device', accountLabel: 'Work account' }
	});
	expect(visibleText(body)).toBe('Pair a second device Work account');
});
