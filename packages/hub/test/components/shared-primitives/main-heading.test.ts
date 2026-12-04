import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import MainHeading from '../../../src/components/shared-primitives/MainHeading.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('MainHeading shows the heading it is given', () => {
	const design = render(MainHeading, {
		props: { heading: 'Enter this code on your iPhone or Mac' }
	});
	const other = render(MainHeading, { props: { heading: 'Pair a second device' } });
	expect(visibleText(design.body)).toBe('Enter this code on your iPhone or Mac');
	expect(visibleText(other.body)).toBe('Pair a second device');
});
