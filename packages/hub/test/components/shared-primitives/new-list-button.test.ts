import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import NewListButton from '../../../src/components/shared-primitives/NewListButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('NewListButton shows its label from each set of props', () => {
	const design = render(NewListButton, { props: { label: 'New list', href: '/lists/new' } });
	const other = render(NewListButton, { props: { label: 'Start a list', href: '/lists/start' } });
	expect(visibleText(design.body)).toBe('New list');
	expect(visibleText(other.body)).toBe('Start a list');
});
