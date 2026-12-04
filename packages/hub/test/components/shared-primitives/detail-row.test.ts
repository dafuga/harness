import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DetailRow from '../../../src/components/shared-primitives/DetailRow.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('DetailRow shows its label and value', () => {
	const account = render(DetailRow, {
		props: { label: 'Account', value: 'Personal account' }
	});
	expect(visibleText(account.body)).toBe('Account Personal account');

	const session = render(DetailRow, {
		props: { label: 'Session for', value: 'Harness UI Work' }
	});
	expect(visibleText(session.body)).toBe('Session for Harness UI Work');
});
