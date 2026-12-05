import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PageHeader from '../../../src/components/shared-primitives/PageHeader.svelte';
import { examples } from '../../../src/components/shared-primitives/PageHeader.examples';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const closeAction = createRawSnippet(() => ({
	render: () =>
		'<button type="button" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>'
}));

test('the review header shows the title it is given beside a Close control', () => {
	const { body } = render(PageHeader, {
		props: { title: 'Review request', variant: 'vault-approval', actions: closeAction }
	});
	expect(visibleText(body)).toBe('Review request');
	expect(body).toMatch(/<(?:hx-)?h1[^>]*>Review request<\/(?:hx-)?h1>/);
	expect(body).toContain('data-variant="vault-approval"');
	expect(body).toContain('aria-label="Close"');
});

test('the review header renders a second, different title from its own props', () => {
	const { body } = render(PageHeader, {
		props: { title: 'Approve access request', variant: 'vault-approval', actions: closeAction }
	});
	expect(visibleText(body)).toBe('Approve access request');
	expect(body).toContain('aria-label="Close"');
});

test('the VaultRequestReviewDialog example reproduces the design title and Close', () => {
	const example = examples.VaultRequestReviewDialog;
	expect(example.variant).toBe('vault-approval');
	const { body } = render(PageHeader, {
		props: { ...example, variant: 'vault-approval' as const }
	});
	expect(visibleText(body)).toBe('Review request');
	expect(body).toContain('aria-label="Close"');
});
