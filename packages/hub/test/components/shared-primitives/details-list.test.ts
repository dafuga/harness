import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DetailsList from '../../../src/components/shared-primitives/DetailsList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('DetailsList shows its design', () => {
	const approved = render(DetailsList, {
		props: {
			rows: [
				{ label: 'Account', value: 'Personal account' },
				{ label: 'Name it gave itself', value: 'harbor-mbp-2' },
				{ label: 'Platform', value: 'macOS 26.1, MacBook Pro' },
				{ label: 'Requested', value: '23:58 from Lisbon, PT' }
			]
		}
	});
	expect(visibleText(approved.body)).toBe(
		'Account Personal account Name it gave itself harbor-mbp-2 Platform macOS 26.1, MacBook Pro Requested 23:58 from Lisbon, PT'
	);

	const other = render(DetailsList, {
		props: {
			rows: [
				{ label: 'Account', value: 'Work account' },
				{ label: 'Requested', value: '09:15 from Berlin, DE' }
			]
		}
	});
	expect(visibleText(other.body)).toBe('Account Work account Requested 09:15 from Berlin, DE');
});
