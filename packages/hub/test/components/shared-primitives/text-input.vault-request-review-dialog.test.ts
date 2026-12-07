import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TextInput, { examples } from '../../../src/components/shared-primitives/TextInput.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('the vault request review text input names its One-time code field and shows no text', () => {
	const { body } = render(TextInput, { props: examples.VaultRequestReviewDialog });
	expect(visibleText(body)).toBe('');
	expect(body).toContain('aria-label="One-time code"');
	expect(body).toContain('data-variant="vault-approval"');
});

test('the vault request review text input names the field it is given and shows no text', () => {
	const { body } = render(TextInput, {
		props: { label: 'Recovery code', variant: 'vault-approval' }
	});
	expect(visibleText(body)).toBe('');
	expect(body).toContain('aria-label="Recovery code"');
	expect(body).not.toContain('One-time code');
});

test('a text input without a label or variant keeps its markup for other pages', () => {
	const { body } = render(TextInput, { props: {} as never });
	expect(visibleText(body)).toBe('');
	expect(body).not.toContain('aria-label');
	expect(body).not.toContain('data-variant');
});
