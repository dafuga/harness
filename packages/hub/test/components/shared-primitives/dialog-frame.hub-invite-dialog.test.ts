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

test('DialogFrame shows the Invite example title in its dialog header', () => {
	const { body } = render(DialogFrame, { props: examples.HubInviteDialog });
	expect(visibleText(body)).toBe('Invite someone');
	expect(body).toContain('data-variant="hubInviteDialog"');
	expect(body).toContain('data-variant="dialog"');
});

test('DialogFrame keeps the Invite close button reachable by its accessible name', () => {
	const { body } = render(DialogFrame, { props: examples.HubInviteDialog });
	expect(body).toContain('aria-label="Close"');
});
