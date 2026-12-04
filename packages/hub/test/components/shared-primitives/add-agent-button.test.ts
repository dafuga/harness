import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import AddAgentButton from '../../../src/components/shared-primitives/AddAgentButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('AddAgentButton shows its design', () => {
	const first = render(AddAgentButton, { props: { label: 'Add agent' } });
	expect(visibleText(first.body)).toBe('Add agent');

	const second = render(AddAgentButton, { props: { label: 'Invite agent' } });
	expect(visibleText(second.body)).toBe('Invite agent');
});
