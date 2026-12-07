import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TextButton, { examples } from '../../../src/components/shared-primitives/TextButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

/** A snippet that renders the given markup as the button's content. */
const content = (html: string) => createRawSnippet(() => ({ render: () => html }));

test('the vault request review Deny frame draws its example text', () => {
	const { body } = render(TextButton, { props: examples.VaultRequestReviewDialog });
	expect(visibleText(body)).toBe('Deny');
	expect(body).toMatch(/text-button-danger/);
});

test('children replace the label when both are given', () => {
	const { body } = render(TextButton, {
		props: { label: 'Get a new code', children: content('<span>Deny</span>') }
	});
	expect(visibleText(body)).toBe('Deny');
	expect(body).not.toContain('Get a new code');
});
