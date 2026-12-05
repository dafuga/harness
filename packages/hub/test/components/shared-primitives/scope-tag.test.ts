import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ScopeTag from '../../../src/components/shared-primitives/ScopeTag.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ScopeTag shows its design', () => {
	const { body } = render(ScopeTag, { props: {} as never });
	expect(visibleText(body)).toBe('Scaffold: replace this with the visible text of the design.');
});
