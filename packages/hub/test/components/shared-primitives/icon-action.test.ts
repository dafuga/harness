import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import IconAction, { example } from '../../../src/components/shared-primitives/IconAction.svelte';

const visibleText = (html: string) =>
	html
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]*>/g, '')
		.replace(/<!--[\s\S]*?-->/g, '')
		.trim();

const first = render(IconAction, { props: example }).body;
const second = render(IconAction, { props: { ...example } }).body;

test('the icon action shows no visible text for either prop set', () => {
	expect(visibleText(first)).toBe('');
	expect(visibleText(second)).toBe('');
});

test('the icon action draws the check glyph from the approved markup', () => {
	for (const body of [first, second]) {
		expect(body).toContain('viewBox="0 0 16 16"');
		expect(body).toContain('<path d="M3.5 8.5 6.5 11.5 12.5 4.5"');
	}
});

test('the icon action uses token colours only', () => {
	expect(first).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
	expect(first).not.toMatch(/\b(rgb|hsl)a?\(/);
});
