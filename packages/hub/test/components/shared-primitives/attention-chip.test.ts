import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import AttentionChip from '../../../src/components/shared-primitives/AttentionChip.svelte';

function visibleText(html: string): string {
	return html
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

describe('AttentionChip', () => {
	it('shows the label passed in the first props set', () => {
		const { body } = render(AttentionChip, { props: { label: 'Laptop overloaded' } });
		expect(visibleText(body)).toContain('Laptop overloaded');
	});

	it('shows a different label passed in the second props set', () => {
		const { body } = render(AttentionChip, { props: { label: '3 need you' } });
		expect(visibleText(body)).toContain('3 need you');
		expect(visibleText(body)).not.toContain('Laptop overloaded');
	});
});
