import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import CreateInvitationButton from '../../../src/components/shared-primitives/CreateInvitationButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('CreateInvitationButton shows the design label from its example props', () => {
	const { body } = render(CreateInvitationButton, { props: { label: 'Create invitation' } });
	expect(visibleText(body)).toBe('Create invitation');
});

test('CreateInvitationButton shows whatever label its caller passes', () => {
	const { body } = render(CreateInvitationButton, { props: { label: 'Send invitation' } });
	expect(visibleText(body)).toBe('Send invitation');
});
