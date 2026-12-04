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
		'<button type="button" aria-label="Close"><svg width="14" height="14" viewBox="0 0 14 14"><path d="M2 2l10 10M12 2L2 12"/></svg></button>'
}));

test('the viewer header shows its example title beside a Close control', () => {
	const { body } = render(PageHeader, { props: examples.HubBrowserViewerDialog });
	expect(visibleText(body)).toBe('Browser viewer');
	expect(body).toContain('data-variant="docked"');
	expect(body).toContain('aria-label="Close"');
});

test('the viewer header renders caller-supplied text and the same Close control', () => {
	const { body } = render(PageHeader, {
		props: { title: 'Review the sign-in link', variant: 'docked', actions: closeAction }
	});
	expect(visibleText(body)).toBe('Review the sign-in link');
	expect(body).toMatch(/<(?:hx-)?h2[^>]*>Review the sign-in link<\/(?:hx-)?h2>/);
	expect(body).toContain('aria-label="Close"');
});
