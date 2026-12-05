import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubTrackerOverviewProjectTabs from '../../../src/components/planning-collaboration/HubTrackerOverviewProjectTabs.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubTrackerOverviewProjectTabs shows the All and Active tabs of the design', () => {
	const { body } = render(HubTrackerOverviewProjectTabs, {
		props: {
			tabs: [
				{ label: 'All', selected: true },
				{ label: 'Active', selected: false }
			]
		}
	});
	expect(visibleText(body)).toBe('All Active');
});

test('HubTrackerOverviewProjectTabs shows the labels it is given', () => {
	const { body } = render(HubTrackerOverviewProjectTabs, {
		props: {
			tabs: [
				{ label: 'Mine', selected: false },
				{ label: 'Shared', selected: true }
			]
		}
	});
	expect(visibleText(body)).toBe('Mine Shared');
});
