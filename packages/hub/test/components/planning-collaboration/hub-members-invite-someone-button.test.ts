import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubMembersInviteSomeoneButton from '../../../src/components/planning-collaboration/HubMembersInviteSomeoneButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubMembersInviteSomeoneButton shows its design', () => {
	const first = render(HubMembersInviteSomeoneButton, { props: { label: 'Invite someone' } });
	expect(visibleText(first.body)).toBe('Invite someone');

	const second = render(HubMembersInviteSomeoneButton, { props: { label: 'Invite teammate' } });
	expect(visibleText(second.body)).toBe('Invite teammate');
});
