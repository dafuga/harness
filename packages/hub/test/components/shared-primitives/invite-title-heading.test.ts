import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import InviteTitleHeading from '../../../src/components/shared-primitives/InviteTitleHeading.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('InviteTitleHeading shows the title it is given', () => {
	const first = render(InviteTitleHeading, { props: { title: 'Invite someone' } });
	expect(visibleText(first.body)).toBe('Invite someone');

	const second = render(InviteTitleHeading, { props: { title: 'Invite a teammate' } });
	expect(visibleText(second.body)).toBe('Invite a teammate');
});
