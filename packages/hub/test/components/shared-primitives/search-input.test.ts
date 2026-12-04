import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import SearchInput from '../../../src/components/shared-primitives/SearchInput.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('SearchInput shows the label it is given as its visible text', () => {
	const tasks = render(SearchInput, { props: { label: 'Search tasks' } });
	expect(visibleText(tasks.body)).toBe('Search tasks');

	const projects = render(SearchInput, { props: { label: 'Search projects' } });
	expect(visibleText(projects.body)).toBe('Search projects');
});
