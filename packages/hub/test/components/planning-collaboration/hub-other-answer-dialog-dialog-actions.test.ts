import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubOtherAnswerDialogDialogActions from '../../../src/components/planning-collaboration/HubOtherAnswerDialogDialogActions.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubOtherAnswerDialogDialogActions shows its design', () => {
	const initial = render(HubOtherAnswerDialogDialogActions, {
		props: { cancelLabel: 'Cancel', sendLabel: 'Send answer', empty: true, busy: false }
	});
	expect(visibleText(initial.body)).toBe('Cancel Send answer');

	const replied = render(HubOtherAnswerDialogDialogActions, {
		props: { cancelLabel: 'Back', sendLabel: 'Post reply', empty: false, busy: true }
	});
	expect(visibleText(replied.body)).toBe('Back Post reply');
});
