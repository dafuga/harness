import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ColumnHeading from '../../../src/components/shared-primitives/ColumnHeading.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ColumnHeading shows its label and count', () => {
	const design = render(ColumnHeading, { props: { label: 'Needs you', count: '3' } });
	expect(visibleText(design.body)).toBe('Needs you 3');

	const other = render(ColumnHeading, { props: { label: 'Blocked', count: '12' } });
	expect(visibleText(other.body)).toBe('Blocked 12');
});
