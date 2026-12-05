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

test('the account menu header shows its Menu heading beside an icon-only Close control', () => {
	const { body } = render(PageHeader, { props: examples.HubAccountMenuDialog });
	expect(visibleText(body)).toBe('Menu');
	expect(body).toContain('data-variant="account-menu-dialog"');
	expect(body).toMatch(/<(?:hx-)?h2[^>]*>Menu<\/(?:hx-)?h2>/);
	expect(body).toContain('aria-label="Close"');
});

test('the account menu header renders caller-supplied title and Close label', () => {
	const { body } = render(PageHeader, {
		props: {
			title: 'Account',
			variant: 'account-menu-dialog',
			closeLabel: 'Dismiss account menu'
		}
	});
	expect(visibleText(body)).toBe('Account');
	expect(body).toContain('aria-label="Dismiss account menu"');
	expect(body).not.toContain('aria-label="Close"');
});
