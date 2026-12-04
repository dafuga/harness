import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PageTitleHeading from '../../../src/components/shared-primitives/PageTitleHeading.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('PageTitleHeading shows the title it is given', () => {
	const { body } = render(PageTitleHeading, { props: { label: 'Harness · Designs' } });
	expect(visibleText(body)).toBe('Harness · Designs');
});

test('PageTitleHeading shows a different title when given different props', () => {
	const { body } = render(PageTitleHeading, { props: { label: 'Tracker · Inbox' } });
	expect(visibleText(body)).toBe('Tracker · Inbox');
});
