import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import IconAction, {
	example
} from '../../../../src/built/components/shared-primitives/IconAction.svelte';

const html = (label: string) => render(IconAction, { props: { label } }).body;

/** Visible text is whatever sits between the button tags, with markup stripped. */
const visibleText = (body: string) =>
	body
		.replace(/<svg[\s\S]*?<\/svg>/g, '')
		.replace(/<[^>]+>/g, '')
		.trim();

test('the example props render one icon-only button with no visible text', () => {
	const body = html(example.label);
	expect(body).toMatch(/<button[^>]*type="button"[^>]*>/);
	expect(body).toContain(`aria-label="${example.label}"`);
	expect(visibleText(body)).toBe('');
});

test('a different label is the accessible name and the glyph stays decorative', () => {
	const body = html('Open details');
	expect(body).toMatch(/<button[^>]*aria-label="Open details"/);
	expect(body).not.toContain('Snooze reminder');
	expect(body).toMatch(/<svg[^>]*aria-hidden="true"/);
	expect(visibleText(body)).toBe('');
});
