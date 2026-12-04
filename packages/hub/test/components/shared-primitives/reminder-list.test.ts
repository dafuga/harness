import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ReminderList from '../../../src/components/shared-primitives/ReminderList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ReminderList shows its design', () => {
	const { body } = render(ReminderList, { props: {} as never });
	expect(visibleText(body)).toBe('Scaffold: replace this with the visible text of the design.');
});
