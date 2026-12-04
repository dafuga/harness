import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import VaultRequestsBrokers from '../../../src/components/planning-collaboration/VaultRequestsBrokers.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('VaultRequestsBrokers shows the heading and each broker row it is given', () => {
	const design = render(VaultRequestsBrokers, {
		props: {
			heading: 'Brokers',
			rows: [
				{ name: 'Atlas-Mac', status: 'Online, checked 12s ago' },
				{ name: 'dcnuc3', status: 'Online, checked 40s ago' }
			]
		}
	});
	expect(visibleText(design.body)).toBe(
		'Brokers Atlas-Mac Online, checked 12s ago dcnuc3 Online, checked 40s ago'
	);

	const other = render(VaultRequestsBrokers, {
		props: {
			heading: 'Computers',
			rows: [{ name: 'Office-PC', status: 'Offline, checked 3m ago' }]
		}
	});
	expect(visibleText(other.body)).toBe('Computers Office-PC Offline, checked 3m ago');
});
