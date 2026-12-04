import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ExclusionListRow from '../../../src/components/shared-primitives/ExclusionListRow.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ExclusionListRow shows the excluded item it is given', () => {
	const design = render(ExclusionListRow, { props: { text: 'Email and SMS' } });
	const other = render(ExclusionListRow, { props: { text: 'Quiet hours' } });
	expect(visibleText(design.body)).toBe('Email and SMS');
	expect(visibleText(other.body)).toBe('Quiet hours');
});
