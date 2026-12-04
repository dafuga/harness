import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DetailList, { example } from '../../../src/components/shared-primitives/DetailList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('DetailList shows its design', () => {
	const { body } = render(DetailList, { props: example });
	expect(visibleText(body)).toBe('Site npmjs.com Computer Studio Mac Time left 45s');
});

test('DetailList shows the rows it is given', () => {
	const { body } = render(DetailList, {
		props: {
			label: 'Other details',
			rows: [
				{ key: 'Owner', value: 'Ada Lovelace', pill: false },
				{ key: 'Queue', value: '3 items', pill: true }
			]
		}
	});
	expect(visibleText(body)).toBe('Owner Ada Lovelace Queue 3 items');
});
