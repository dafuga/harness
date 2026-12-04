import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DialogFrame from '../../../src/components/shared-primitives/DialogFrame.svelte';
import { examples } from '../../../src/components/shared-primitives/DialogFrame.examples';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('DialogFrame shows the Agents example title and supporting text', () => {
	const { body } = render(DialogFrame, { props: examples.HubAgentsDialog });
	expect(visibleText(body)).toBe('Agents 3 working · 6 agents on 3 computers');
	expect(body).toContain('data-variant="hubAgentsDialog"');
});

test('DialogFrame keeps the Agents close button reachable by its accessible name', () => {
	const { body } = render(DialogFrame, { props: examples.HubAgentsDialog });
	expect(body).toContain('aria-label="Close"');
});
