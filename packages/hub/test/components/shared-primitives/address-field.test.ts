import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import AddressField from '../../../src/components/shared-primitives/AddressField.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('AddressField shows the design URL as a link', () => {
	const { body } = render(AddressField, { props: { url: 'https://auth.openai.com/log-in' } });
	expect(visibleText(body)).toBe('https://auth.openai.com/log-in');
	expect(body).toContain('href="https://auth.openai.com/log-in"');
});

test('AddressField shows a different URL it is given', () => {
	const { body } = render(AddressField, { props: { url: 'https://example.com/account' } });
	expect(visibleText(body)).toBe('https://example.com/account');
	expect(body).toContain('href="https://example.com/account"');
});

test('AddressField keeps a non-web address as plain text', () => {
	const { body } = render(AddressField, { props: { url: 'javascript:alert(1)' } });
	expect(visibleText(body)).toBe('javascript:alert(1)');
	expect(body).not.toContain('href=');
});
