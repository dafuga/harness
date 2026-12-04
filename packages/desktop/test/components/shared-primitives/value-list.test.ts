import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ValueList from '../../../src/components/shared-primitives/ValueList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ValueList shows its values as a list', () => {
	const { body } = render(ValueList, { props: { values: ['x, y, choice'] } });
	expect(body).toContain('role="list"');
	expect(visibleText(body)).toBe('x, y, choice');
});

test('ValueList shows every value of a different set of props', () => {
	const { body } = render(ValueList, {
		props: { values: ['key-collected, door-opened', 'x, y, choice'] }
	});
	expect(visibleText(body)).toBe('key-collected, door-opened x, y, choice');
});
