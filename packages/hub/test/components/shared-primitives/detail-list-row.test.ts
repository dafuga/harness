import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DetailListRow from '../../../src/components/shared-primitives/DetailListRow.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&#39;|&apos;/g, "'")
		.replace(/&quot;/g, '"')
		.replace(/&amp;/g, '&')
		.replace(/\s+/g, ' ')
		.trim();

test('DetailListRow shows the Account row of the design', () => {
	const { body } = render(DetailListRow, {
		props: { label: 'Account', value: 'daniel@github', note: "Comes from the vault item 'GitHub'." }
	});
	expect(visibleText(body)).toBe("Account daniel@github Comes from the vault item 'GitHub'.");
});

test('DetailListRow shows other synthetic label and value text', () => {
	const { body } = render(DetailListRow, {
		props: { label: 'Service', value: 'github.com', note: 'Stored in the vault item Synthetic.' }
	});
	expect(visibleText(body)).toBe('Service github.com Stored in the vault item Synthetic.');
});
