import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubRemindersPage from '../../src/routes/(projects-sessions)/reminders/+page.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubRemindersPage shows its design', () => {
	const { body } = render(HubRemindersPage, { props: {} as never });
	expect(visibleText(body)).toBe('Scaffold: replace this with the visible text of the design.');
});
