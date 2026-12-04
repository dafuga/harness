import { createRawSnippet } from 'svelte';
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

test('the vault request review frame shows its example title and close control', () => {
	const { body } = render(DialogFrame, { props: examples.VaultRequestReviewDialog });
	expect(visibleText(body)).toBe('Review request');
	expect(body).toContain('data-variant="vault-approval"');
	expect(body).toContain('aria-label="Close"');
});

test('the vault request review frame shows the title and close label it is given', () => {
	const { body } = render(DialogFrame, {
		props: { title: 'Approve login', closeLabel: 'Dismiss', variant: 'vault-approval' }
	});
	expect(visibleText(body)).toBe('Approve login');
	expect(body).toContain('aria-label="Dismiss"');
});

test('the vault request review frame renders the page content in its body slot', () => {
	const children = createRawSnippet(() => ({
		render: () => '<p>Verification code only</p>'
	}));
	const { body } = render(DialogFrame, {
		props: { title: 'Review request', variant: 'vault-approval', children }
	});
	expect(visibleText(body)).toBe('Review request Verification code only');
});
