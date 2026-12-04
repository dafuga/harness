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

test('HubAgentsRosterToolbar shows its design', () => {
	const { body } = render(HubAgentsRosterToolbar, { props: {} as never });
	expect(visibleText(body)).toBe('Scaffold: replace this with the visible text of the design.');
});
