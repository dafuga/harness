import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import IconAction from '../../../src/components/shared-primitives/IconAction.svelte';

// Strip tags and hydration comments, leaving only the visible text.
function visibleText(html: string): string {
	return html
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]*>/g, '')
		.trim();
}

describe('IconAction', () => {
	it('renders the first prop set with no visible text and its accessible name', () => {
		const { body } = render(IconAction, { props: { label: 'Mark done' } });
		expect(visibleText(body)).toBe('');
		expect(body).toContain('aria-label="Mark done"');
		expect(body).toContain('<path d="M3.5 8.5 6.5 11.5 12.5 4.5"');
	});

	it('renders the second prop set with no visible text and its accessible name', () => {
		const { body } = render(IconAction, { props: { label: 'Snooze reminder' } });
		expect(visibleText(body)).toBe('');
		expect(body).toContain('aria-label="Snooze reminder"');
		expect(body).toContain('<path d="M3.5 8.5 6.5 11.5 12.5 4.5"');
	});
});
