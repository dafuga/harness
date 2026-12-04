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

test('ItemRow shows its title, meta line and status badge', () => {
	const { body } = render(ItemRow, {
		props: {
			title: 'Approve the Atlas release candidate',
			meta: 'Atlas · asked 40 min ago',
			status: 'Needs you'
		}
	});
	expect(visibleText(body)).toBe(
		'Approve the Atlas release candidate Atlas · asked 40 min ago Needs you'
	);
});

test('ItemRow shows other props and a warning tone', () => {
	const { body } = render(ItemRow, {
		props: {
			title: 'Review the Nova staging deploy',
			meta: 'Nova · asked 2 h ago',
			status: 'Blocked',
			tone: 'warning'
		}
	});
	expect(visibleText(body)).toBe('Review the Nova staging deploy Nova · asked 2 h ago Blocked');
	expect(body).toContain('data-tone="warning"');
});
