import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubAgentsRosterFootnote from '../../../src/components/planning-collaboration/HubAgentsRosterFootnote.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubAgentsRosterFootnote shows the note it is given', () => {
	const first =
		'Chief of Staff first, then agents that need you, working, idle, offline. Open chat opens the chat dock in the bottom-right corner; Add agent opens the existing dialog for adding or removing a session.';
	const second = 'Reviewers first, then agents waiting on a decision. Add agent opens the dialog.';
	expect(visibleText(render(HubAgentsRosterFootnote, { props: { note: first } }).body)).toBe(first);
	expect(visibleText(render(HubAgentsRosterFootnote, { props: { note: second } }).body)).toBe(
		second
	);
});
