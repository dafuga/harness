import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import IconTile, { example } from '../../../src/components/shared-primitives/IconTile.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('IconTile shows no visible text for either prop set', () => {
	for (const props of [example, {}]) {
		const { body } = render(IconTile, { props: props as never });
		expect(visibleText(body)).toBe('');
	}
});
