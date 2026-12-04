import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import HubAgentsRosterFootnote, {
	example
} from '../../../src/components/planning-collaboration/HubAgentsRosterFootnote.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

describe('HubAgentsRosterFootnote', () => {
	test('shows the roster order and action note from its design props', () => {
		const { body } = render(HubAgentsRosterFootnote, { props: example });
		expect(visibleText(body)).toBe(example.note);
	});

	test('shows a different note when the composing part passes other props', () => {
		const note = 'Chief of Staff first, then agents that need you. Add agent opens the dialog.';
		const { body } = render(HubAgentsRosterFootnote, { props: { note } });
		expect(visibleText(body)).toBe(note);
	});
});
