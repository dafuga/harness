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
		'<button type="button" aria-label="Close"><svg viewBox="0 0 16 16"><path d="M3 3l10 10M13 3L3 13"/></svg></button>'
}));

test('the add-login header shows the title it is given beside a Close control', () => {
	const { body } = render(PageHeader, {
		props: { title: 'Add login', variant: 'vault-add-login', actions: closeAction }
	});
	expect(visibleText(body)).toBe('Add login');
	expect(body).toMatch(/<(?:hx-)?h1[^>]*>Add login<\/(?:hx-)?h1>/);
	expect(body).toContain('data-variant="vault-add-login"');
	expect(body).toContain('aria-label="Close"');
});

test('the add-login header renders a second, different title from its own props', () => {
	const { body } = render(PageHeader, {
		props: { title: 'Add login for npm', variant: 'vault-add-login', actions: closeAction }
	});
	expect(visibleText(body)).toBe('Add login for npm');
	expect(body).toContain('aria-label="Close"');
});

test('the VaultAddLoginDialog example reproduces the design title and Close', () => {
	const example = examples.VaultAddLoginDialog;
	expect(example.variant).toBe('vault-add-login');
	const { body } = render(PageHeader, {
		props: { ...example, variant: 'vault-add-login' as const }
	});
	expect(visibleText(body)).toBe('Add login');
	expect(body).toMatch(/class="vault-add-login-close[^"]*"/);
	expect(body).toContain('aria-label="Close"');
});
