import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TextAction from '../../../src/components/shared-primitives/TextAction.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('TextAction shows the action label it is given', () => {
	const tasks = render(TextAction, { props: { label: 'Open Tasks' } });
	expect(visibleText(tasks.body)).toBe('Open Tasks');

	const computers = render(TextAction, { props: { label: 'Open Computers' } });
	expect(visibleText(computers.body)).toBe('Open Computers');
});
