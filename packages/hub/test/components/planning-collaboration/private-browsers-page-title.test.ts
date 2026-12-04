import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PrivateBrowsersPageTitle from '../../../src/components/planning-collaboration/PrivateBrowsersPageTitle.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('PrivateBrowsersPageTitle shows the title it is given', () => {
	const { body } = render(PrivateBrowsersPageTitle, { props: { title: 'Private browsers' } });
	expect(visibleText(body)).toBe('Private browsers');
	const other = render(PrivateBrowsersPageTitle, { props: { title: 'Work browsers' } });
	expect(visibleText(other.body)).toBe('Work browsers');
});
