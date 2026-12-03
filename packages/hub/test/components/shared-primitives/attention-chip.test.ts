import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import AttentionChip from '../../../src/components/shared-primitives/AttentionChip.svelte';

function visibleText(html: string): string {
	return html
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, '')
		.replace(/\s+/g, ' ')
		.trim();
}

describe('AttentionChip', () => {
	it('shows the first set of props as visible text', () => {
		const { body } = render(AttentionChip, { props: { text: 'Laptop overloaded' } });
		expect(visibleText(body)).toBe('Laptop overloaded');
	});

	it('shows a second set of props as visible text', () => {
		const { body } = render(AttentionChip, { props: { text: '3 need you' } });
		expect(visibleText(body)).toBe('3 need you');
	});
});
