import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubRemindersTopBar from '../../../src/components/planning-collaboration/HubRemindersTopBar.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubRemindersTopBar shows its design', () => {
	const { body } = render(HubRemindersTopBar, { props: {} as never });
	expect(visibleText(body)).toBe('Scaffold: replace this with the visible text of the design.');
});
