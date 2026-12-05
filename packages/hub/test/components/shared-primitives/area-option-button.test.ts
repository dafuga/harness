import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import AreaOptionButton from '../../../src/components/shared-primitives/AreaOptionButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('AreaOptionButton shows each label it is given', () => {
	const work = render(AreaOptionButton, { props: { label: 'Work' } });
	expect(visibleText(work.body)).toBe('Work');

	const personal = render(AreaOptionButton, { props: { label: 'Personal' } });
	expect(visibleText(personal.body)).toBe('Personal');
});
