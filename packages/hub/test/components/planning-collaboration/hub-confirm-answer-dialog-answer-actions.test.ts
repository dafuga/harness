import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubConfirmAnswerDialogAnswerActions from '../../../src/components/planning-collaboration/HubConfirmAnswerDialogAnswerActions.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubConfirmAnswerDialogAnswerActions shows its design', () => {
	const design = render(HubConfirmAnswerDialogAnswerActions, {
		props: { cancelLabel: 'Cancel', confirmLabel: 'Confirm answer' }
	});
	expect(visibleText(design.body)).toBe('Cancel Confirm answer');

	const other = render(HubConfirmAnswerDialogAnswerActions, {
		props: { cancelLabel: 'Back', confirmLabel: 'Save choice' }
	});
	expect(visibleText(other.body)).toBe('Back Save choice');
});
