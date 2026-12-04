import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubHomePageNote from '../../../src/components/planning-collaboration/HubHomePageNote.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubHomePageNote shows the text it is given', () => {
	const first = render(HubHomePageNote, {
		props: {
			text: 'Home is the dashboard: each tile opens its page. The board now lives on Tasks, reminders on Reminders and agents on Agents.'
		}
	});
	expect(visibleText(first.body)).toBe(
		'Home is the dashboard: each tile opens its page. The board now lives on Tasks, reminders on Reminders and agents on Agents.'
	);

	const second = render(HubHomePageNote, {
		props: { text: 'Reminders are listed on their own page.' }
	});
	expect(visibleText(second.body)).toBe('Reminders are listed on their own page.');
});
