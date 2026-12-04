import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DestinationRow from '../../../src/components/shared-primitives/DestinationRow.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('DestinationRow shows its design', () => {
	const withCaption = render(DestinationRow, {
		props: { label: 'Devices', caption: '3 paired', href: '#devices' }
	});
	expect(visibleText(withCaption.body)).toBe('3 paired Devices');

	const withoutCaption = render(DestinationRow, { props: { label: 'Vault', href: '#vault' } });
	expect(visibleText(withoutCaption.body)).toBe('Vault');
});
