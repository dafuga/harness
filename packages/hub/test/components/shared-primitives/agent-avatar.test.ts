import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import AgentAvatar from '../../../src/components/shared-primitives/AgentAvatar.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('AgentAvatar shows its initials', () => {
	const { body } = render(AgentAvatar, { props: { initials: 'CS' } });
	expect(visibleText(body)).toBe('CS');
});

test('AgentAvatar shows other initials passed as props', () => {
	const { body } = render(AgentAvatar, { props: { initials: 'AB' } });
	expect(visibleText(body)).toBe('AB');
});
