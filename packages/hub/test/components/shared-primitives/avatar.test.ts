import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import Avatar, { example } from '../../../src/components/shared-primitives/Avatar.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('Avatar shows only its icon, with no visible text, for the example props', () => {
	const { body } = render(Avatar, { props: {} as never });
	expect(visibleText(body)).toBe('');
});

test('Avatar shows no visible text when rendered with the module example props', () => {
	const { body } = render(Avatar, { props: example as never });
	expect(visibleText(body)).toBe('');
});
