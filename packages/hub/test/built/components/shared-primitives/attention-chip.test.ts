import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import AttentionChip, {
	example
} from '../../../../src/built/components/shared-primitives/AttentionChip.svelte';

const visibleText = (body: string) =>
	body
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, '')
		.trim();

test('renders the monitor chip label from the example props', () => {
	const body = render(AttentionChip, { props: { ...example, leading: 'monitor' as const } }).body;
	expect(visibleText(body)).toBe('Laptop overloaded');
	expect(body).toContain('<svg');
	expect(body).not.toContain('attention-chip-dot');
});

test('renders a different label with a dot marker and no icon', () => {
	const body = render(AttentionChip, { props: { label: '3 need you', leading: 'dot' } }).body;
	expect(visibleText(body)).toBe('3 need you');
	expect(body).toContain('attention-chip-dot');
	expect(body).not.toContain('<svg');
});
