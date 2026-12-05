import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DestinationsMenu, {
	example
} from '../../../src/components/shared-primitives/DestinationsMenu.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('DestinationsMenu shows its design', () => {
	const { body } = render(DestinationsMenu, { props: example });
	expect(visibleText(body)).toBe(
		'Projects 3 paired Devices 2 requests waiting Vault Needs you inbox Plans and schedule Agent settings 3 designs Design options Download apps'
	);
});

test('DestinationsMenu takes its rows from props', () => {
	const { body } = render(DestinationsMenu, {
		props: {
			rows: [
				{ label: 'Inbox', href: '#inbox' },
				{ label: 'Phones', caption: '1 paired', href: '#phones' },
				{ label: 'Presets', caption: '4 saved' }
			]
		}
	});
	expect(visibleText(body)).toBe('Inbox 1 paired Phones 4 saved Presets');
});
