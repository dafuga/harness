import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubInviteDialogCreateInvitationFooter from '../../../src/components/planning-collaboration/HubInviteDialogCreateInvitationFooter.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubInviteDialogCreateInvitationFooter shows the label it is given', () => {
	const design = render(HubInviteDialogCreateInvitationFooter, {
		props: { label: 'Create invitation' }
	});
	const other = render(HubInviteDialogCreateInvitationFooter, {
		props: { label: 'Send invitation' }
	});
	expect(visibleText(design.body)).toBe('Create invitation');
	expect(visibleText(other.body)).toBe('Send invitation');
});
