import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubTrackerOverviewProjectsPageHeader from '../../../src/components/planning-collaboration/HubTrackerOverviewProjectsPageHeader.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubTrackerOverviewProjectsPageHeader shows its heading and new project action', () => {
	const design = render(HubTrackerOverviewProjectsPageHeader, {
		props: { title: 'Projects', newProjectLabel: 'New project' }
	});
	expect(visibleText(design.body)).toBe('Projects New project');

	const other = render(HubTrackerOverviewProjectsPageHeader, {
		props: { title: 'Archived projects', newProjectLabel: 'Add project' }
	});
	expect(visibleText(other.body)).toBe('Archived projects Add project');
});
