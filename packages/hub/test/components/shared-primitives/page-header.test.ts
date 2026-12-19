import { render } from 'svelte/server';
import { test, expect } from 'vitest';
import PageHeader from '../../../src/components/shared-primitives/PageHeader.svelte';
test('PageHeader renders its supplied data and controls', () => {
	const html = render(PageHeader, {
		props: { title: 'Tasks', summary: 'No tasks', placeholder: 'Search', search: 'match' }
	}).body;
	for (const expected of ['Tasks', 'No tasks', 'aria-label="Search"', 'value="match"'])
		expect(html).toContain(expected);
});
