import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ItemRow from '../../../src/components/shared-primitives/ItemRow.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ItemRow shows its title, meta and status from two different prop sets', () => {
	const design = render(ItemRow, {
		props: {
			title: 'Approve the Atlas release candidate',
			meta: 'Atlas · asked 40 min ago',
			status: 'Needs you'
		}
	});
	expect(visibleText(design.body)).toBe(
		'Approve the Atlas release candidate Atlas · asked 40 min ago Needs you'
	);

	const other = render(ItemRow, {
		props: {
			title: 'Review the billing export',
			meta: 'Finance · asked 2 h ago',
			status: 'Blocked'
		}
	});
	expect(visibleText(other.body)).toBe('Review the billing export Finance · asked 2 h ago Blocked');
});
