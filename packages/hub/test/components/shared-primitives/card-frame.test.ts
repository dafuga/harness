import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import CardFrame, { example } from '../../../src/components/shared-primitives/CardFrame.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('CardFrame shows its title and divided detail rows', () => {
	const { body } = render(CardFrame, { props: example });
	expect(visibleText(body)).toBe(
		'Add a login for npm Site npmjs.com Computer Studio Mac Time left 45s'
	);
});

test('CardFrame shows whatever title and rows the caller passes', () => {
	const { body } = render(CardFrame, {
		props: {
			title: 'Add a token for pypi',
			rows: [
				{ key: 'Site', value: 'pypi.org' },
				{ key: 'Expires', value: '12 min', pill: true }
			]
		}
	});
	expect(visibleText(body)).toBe('Add a token for pypi Site pypi.org Expires 12 min');
});
