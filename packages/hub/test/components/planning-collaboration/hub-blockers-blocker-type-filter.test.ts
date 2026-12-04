import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubBlockersBlockerTypeFilter from '../../../src/components/planning-collaboration/HubBlockersBlockerTypeFilter.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubBlockersBlockerTypeFilter shows its design', () => {
	const design = render(HubBlockersBlockerTypeFilter, {
		props: {
			groupLabel: 'Blocker type',
			filters: [
				{ label: 'All', selected: true },
				{ label: 'Decision', selected: false },
				{ label: 'Cost', selected: false },
				{ label: 'Access', selected: false },
				{ label: 'Waiting', selected: false },
				{ label: 'Person', selected: false },
				{ label: 'Technical', selected: false }
			]
		}
	});
	expect(visibleText(design.body)).toBe('All Decision Cost Access Waiting Person Technical');

	const other = render(HubBlockersBlockerTypeFilter, {
		props: {
			groupLabel: 'Item type',
			filters: [
				{ label: 'Waiting', selected: true },
				{ label: 'Person', selected: false }
			]
		}
	});
	expect(visibleText(other.body)).toBe('Waiting Person');
});
