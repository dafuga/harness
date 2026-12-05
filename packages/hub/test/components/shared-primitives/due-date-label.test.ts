import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DueDateLabel from '../../../src/components/shared-primitives/DueDateLabel.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('DueDateLabel shows the date it is given', () => {
	const { body } = render(DueDateLabel, { props: { text: 'Sat 5 Dec' } });
	expect(visibleText(body)).toBe('Sat 5 Dec');
});

test('DueDateLabel shows a different state text it is given', () => {
	const { body } = render(DueDateLabel, { props: { text: 'Due now' } });
	expect(visibleText(body)).toBe('Due now');
});
