import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ProjectFilter from '../../../src/components/shared-primitives/ProjectFilter.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ProjectFilter shows the label it is given', () => {
	const { body } = render(ProjectFilter, { props: { label: 'All projects' } });
	expect(visibleText(body)).toBe('All projects');
});

test('ProjectFilter shows a different label when given different props', () => {
	const { body } = render(ProjectFilter, { props: { label: 'Team projects' } });
	expect(visibleText(body)).toBe('Team projects');
});
