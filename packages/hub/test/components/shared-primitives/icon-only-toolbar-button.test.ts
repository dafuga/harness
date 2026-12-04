import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import IconOnlyToolbarButton from '../../../src/components/shared-primitives/IconOnlyToolbarButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('IconOnlyToolbarButton shows no visible text for either label', () => {
	const bodies = [{ label: 'Back' }, { label: 'Forward' }].map(
		(props) => render(IconOnlyToolbarButton, { props }).body
	);
	expect(bodies.map(visibleText)).toEqual(['', '']);
});
