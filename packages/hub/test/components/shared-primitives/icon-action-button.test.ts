import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import IconActionButton from '../../../src/components/shared-primitives/IconActionButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('IconActionButton shows its design', () => {
	const first = render(IconActionButton, { props: { label: 'Mark done' } });
	const second = render(IconActionButton, { props: { label: 'Snooze reminder' } });
	expect(visibleText(first.body)).toBe('');
	expect(visibleText(second.body)).toBe('');
	expect(first.body).toContain('aria-label="Mark done"');
	expect(second.body).toContain('aria-label="Snooze reminder"');
});
