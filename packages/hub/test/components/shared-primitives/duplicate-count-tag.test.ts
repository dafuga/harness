import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DuplicateCountTag from '../../../src/components/shared-primitives/DuplicateCountTag.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('DuplicateCountTag shows the merged-duplicate text it is given', () => {
	const two = render(DuplicateCountTag, { props: { text: '2 duplicates merged' } }).body;
	const three = render(DuplicateCountTag, { props: { text: '3 duplicates merged' } }).body;
	expect([visibleText(two), visibleText(three)]).toEqual([
		'2 duplicates merged',
		'3 duplicates merged'
	]);
});
