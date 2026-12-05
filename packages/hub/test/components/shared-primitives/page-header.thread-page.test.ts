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

test('the ThreadPage example shows its title, source line and named close control', () => {
	const { body } = render(PageHeader, { props: examples.ThreadPage });

	expect(visibleText(body)).toBe('Order activity · Thread #3 Desktop · v3 · selected region');
	expect(body).toMatch(/<(?:hx-)?h2[^>]*>Order activity · Thread #3<\/(?:hx-)?h2>/);
	expect(body).toContain('aria-label="Close conversation"');
	expect(body).toContain('data-variant="thread-page"');
});

test('the thread page header draws whatever title, source line and close label it is given', () => {
	const { body } = render(PageHeader, {
		props: {
			title: 'Invoice review · Thread #9',
			subtitle: 'Mobile · v5 · all regions',
			closeLabel: 'Close review',
			variant: 'thread-page',
			onClose: () => undefined
		}
	});

	expect(visibleText(body)).toBe('Invoice review · Thread #9 Mobile · v5 · all regions');
	expect(body).toContain('aria-label="Close review"');
	expect(body).not.toContain('Close conversation');
	expect(body).not.toContain('Order activity');
});
