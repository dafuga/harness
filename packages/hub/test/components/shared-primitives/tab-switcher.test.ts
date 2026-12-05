import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TabSwitcher, { example } from '../../../src/components/shared-primitives/TabSwitcher.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('TabSwitcher shows its tab labels for the design and for other data', () => {
	const design = render(TabSwitcher, { props: example });
	expect(visibleText(design.body)).toBe('All Active');

	const other = render(TabSwitcher, {
		props: {
			tabs: [
				{ label: 'Open', selected: true },
				{ label: 'Closed', selected: false }
			]
		}
	});
	expect(visibleText(other.body)).toBe('Open Closed');
});
