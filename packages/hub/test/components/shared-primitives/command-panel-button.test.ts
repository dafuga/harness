import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import CommandPanelButton from '../../../src/components/shared-primitives/CommandPanelButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('CommandPanelButton shows its design', () => {
	const first = render(CommandPanelButton, { props: { label: 'Command details' } });
	expect(visibleText(first.body)).toBe('Command details');

	const second = render(CommandPanelButton, { props: { label: 'Session command log' } });
	expect(visibleText(second.body)).toBe('Session command log');
});
