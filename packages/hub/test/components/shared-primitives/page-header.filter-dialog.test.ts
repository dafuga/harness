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

test('the filter dialog variant shows its title and a labelled close button', () => {
	const { body } = render(PageHeader, {
		props: { variant: 'filter-dialog', title: 'Filters', closeLabel: 'Close' }
	});
	expect(visibleText(body)).toBe('Filters');
	expect(body).toMatch(/<(?:hx-)?h2[^>]*>Filters<\/(?:hx-)?h2>/);
	expect(body).toContain('aria-label="Close"');
	expect(body).toContain('data-variant="filter-dialog"');
});

test('the filter dialog variant renders a second, different title and close label from its props', () => {
	const { body } = render(PageHeader, {
		props: { variant: 'filter-dialog', title: 'Refine results', closeLabel: 'Dismiss' }
	});
	expect(visibleText(body)).toBe('Refine results');
	expect(body).toContain('aria-label="Dismiss"');
	expect(body).not.toContain('aria-label="Close"');
});

test('the FilterDialog example reproduces the design header and keeps the earlier examples', () => {
	const { body } = render(PageHeader, { props: examples.FilterDialog });
	expect(visibleText(body)).toBe('Filters');
	expect(body).toContain('aria-label="Close"');
	expect(Object.keys(examples)).toContain('PhoneConnectionDialog');
	expect(Object.keys(examples)).toContain('HubAgentsPage');
});
