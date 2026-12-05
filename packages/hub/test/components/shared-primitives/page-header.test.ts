import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PageHeader from '../../../src/components/shared-primitives/PageHeader.svelte';
import { example } from '../../../src/components/shared-primitives/PageHeader.examples';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const exportAction = createRawSnippet(() => ({
	render: () => '<button type="button">Export</button>'
}));

test('PageHeader shows its title, subtitle and caller actions', () => {
	const scheduled = render(PageHeader, { props: example });
	expect(visibleText(scheduled.body)).toBe('Scheduled tasks 6 upcoming · 5 routines Schedule');

	const invoices = render(PageHeader, { props: { title: 'Invoices', actions: exportAction } });
	expect(visibleText(invoices.body)).toBe('Invoices Export');
});

test('a page heading uses h1 and leaves no empty action group', () => {
	const { body } = render(PageHeader, { props: { title: 'Settings', variant: 'page' } });
	expect(visibleText(body)).toBe('Settings');
	expect(body).toMatch(/<(?:hx-)?h1[^>]*>Settings<\/(?:hx-)?h1>/);
	expect(body).not.toContain('<button');
});

test('a dialog heading accepts a caller action alongside Close', () => {
	const actions = createRawSnippet(() => ({
		render: () =>
			'<div><button type="button">Invite someone</button><button type="button" aria-label="Close"></button></div>'
	}));
	const { body } = render(PageHeader, { props: { title: 'Members', variant: 'dialog', actions } });
	expect(visibleText(body)).toBe('Members Invite someone');
	expect(body).toMatch(/<(?:hx-)?h2[^>]*>Members<\/(?:hx-)?h2>/);
	expect(body).toContain('aria-label="Close"');
});
