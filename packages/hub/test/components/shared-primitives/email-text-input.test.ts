import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import EmailTextInput from '../../../src/components/shared-primitives/EmailTextInput.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('EmailTextInput draws an empty input with no visible text for each prop set', () => {
	const first = render(EmailTextInput, {
		props: { id: 'invite-email', name: 'email', value: '', label: 'Email', required: true }
	});
	const second = render(EmailTextInput, {
		props: {
			id: 'invitee-address',
			name: 'invitee',
			value: '',
			label: 'Invitee email',
			required: false
		}
	});
	expect([visibleText(first.body), visibleText(second.body)]).toEqual(['', '']);
});
