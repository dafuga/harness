import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PageHeader, { example } from '../../../src/components/shared-primitives/PageHeader.svelte';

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
