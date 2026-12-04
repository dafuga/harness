import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubAccountMenuDialogSignOutFooter from '../../../src/components/planning-collaboration/HubAccountMenuDialogSignOutFooter.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubAccountMenuDialogSignOutFooter shows the label it is given', () => {
	const { body } = render(HubAccountMenuDialogSignOutFooter, { props: { label: 'Sign out' } });
	expect(visibleText(body)).toBe('Sign out');
});

test('HubAccountMenuDialogSignOutFooter shows a different label from new props', () => {
	const { body } = render(HubAccountMenuDialogSignOutFooter, {
		props: { label: 'Leave this account' }
	});
	expect(visibleText(body)).toBe('Leave this account');
});
