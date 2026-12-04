import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TabButton from '../../../src/components/shared-primitives/TabButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

/** The opening tag of the rendered native button. */
const openingTag = (body: string) => body.match(/<button\b[^>]*>/)?.[0] ?? '';

test('TabButton shows its design and state', () => {
	const first = render(TabButton, { props: { label: 'Preview' } });
	const second = render(TabButton, { props: { label: 'Checkpoints' } });
	expect(visibleText(first.body)).toBe('Preview');
	expect(visibleText(second.body)).toBe('Checkpoints');

	// Unsupplied state adds no aria-pressed and leaves the button enabled.
	expect(openingTag(first.body)).not.toMatch(/aria-pressed/);
	expect(openingTag(first.body)).not.toMatch(/\sdisabled[\s=>]/);

	const selected = render(TabButton, { props: { label: 'Preview', pressed: true } });
	const unselected = render(TabButton, { props: { label: 'Preview', pressed: false } });
	expect(openingTag(selected.body)).toMatch(/aria-pressed="true"/);
	expect(openingTag(unselected.body)).toMatch(/aria-pressed="false"/);

	const gated = render(TabButton, { props: { label: 'Preview', disabled: true } });
	expect(openingTag(gated.body)).toMatch(/\sdisabled[\s=>]/);
	expect(visibleText(gated.body)).toBe('Preview');
});
