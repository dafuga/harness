import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import MenuHeading from '../../../src/components/shared-primitives/MenuHeading.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('MenuHeading shows the title it is given', () => {
	const first = render(MenuHeading, { props: { title: 'Menu' } });
	expect(visibleText(first.body)).toBe('Menu');

	const second = render(MenuHeading, { props: { title: 'Account menu' } });
	expect(visibleText(second.body)).toBe('Account menu');
});
