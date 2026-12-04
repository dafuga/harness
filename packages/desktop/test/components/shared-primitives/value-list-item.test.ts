import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ValueListItem from '../../../src/components/shared-primitives/ValueListItem.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ValueListItem shows its value text', () => {
	const { body } = render(ValueListItem, { props: { value: 'x, y, choice' } });
	expect(visibleText(body)).toBe('x, y, choice');
});

test('ValueListItem shows a different value text from other props', () => {
	const { body } = render(ValueListItem, { props: { value: 'key-collected, door-opened' } });
	expect(visibleText(body)).toBe('key-collected, door-opened');
});
