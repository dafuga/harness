import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubAgentsRosterToolbar from '../../../src/components/planning-collaboration/HubAgentsRosterToolbar.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubAgentsRosterToolbar shows its summary and Add agent button from props', () => {
	const first = render(HubAgentsRosterToolbar, {
		props: { summary: '6 · 1 needs you · 3 working', addLabel: 'Add agent' }
	});
	expect(visibleText(first.body)).toBe('6 · 1 needs you · 3 working Add agent');

	const second = render(HubAgentsRosterToolbar, {
		props: { summary: '2 · 0 needs you · 1 working', addLabel: 'New agent' }
	});
	expect(visibleText(second.body)).toBe('2 · 0 needs you · 1 working New agent');
});
