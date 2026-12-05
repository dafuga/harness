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
		'<button type="button" aria-label="Close"><svg viewBox="0 0 14 14"><path d="M2 2l10 10M12 2L2 12"/></svg></button>'
}));

test('the import header shows the request title it is given beside a Close control', () => {
	const { body } = render(PageHeader, {
		props: { title: 'Password import request', variant: 'vault-import', actions: closeAction }
	});
	expect(visibleText(body)).toBe('Password import request');
	expect(body).toMatch(/<(?:hx-)?h1[^>]*>Password import request<\/(?:hx-)?h1>/);
	expect(body).toContain('data-variant="vault-import"');
	expect(body).toContain('aria-label="Close"');
});

test('the import header renders a second, different title from its own props', () => {
	const { body } = render(PageHeader, {
		props: { title: 'Import request for npm', variant: 'vault-import', actions: closeAction }
	});
	expect(visibleText(body)).toBe('Import request for npm');
	expect(body).toContain('aria-label="Close"');
});

test('the VaultImportDialog example reproduces the design title and Close', () => {
	const example = examples.VaultImportDialog;
	expect(example.variant).toBe('vault-import');
	const { body } = render(PageHeader, {
		props: { ...example, variant: 'vault-import' as const }
	});
	expect(visibleText(body)).toBe('Password import request');
	expect(body).toMatch(/class="vault-import-close[^"]*"/);
	expect(body).toContain('aria-label="Close"');
});
