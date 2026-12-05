import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubConfirmAnswerDialogDecisionSummary from '../../../src/components/planning-collaboration/HubConfirmAnswerDialogDecisionSummary.svelte';

/** The text a person reads in the rendered markup. Inline spans and Svelte's hydration comments join their text without a gap. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<\/?(?:hx-)?span[^>]*>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubConfirmAnswerDialogDecisionSummary shows its question and effect for each answer', () => {
	const first = render(HubConfirmAnswerDialogDecisionSummary, {
		props: {
			decisionKind: 'Scope',
			optionLabel: 'Approve the plan',
			optionEffect: 'Records the answer and lets the build continue.'
		}
	});
	expect(visibleText(first.body)).toBe(
		'This is a Scope decision. Answer Approve the plan? Records the answer and lets the build continue.'
	);

	const second = render(HubConfirmAnswerDialogDecisionSummary, {
		props: {
			decisionKind: 'Deploy',
			optionLabel: 'Hold release',
			optionEffect: 'Keeps the release paused until review.'
		}
	});
	expect(visibleText(second.body)).toBe(
		'This is a Deploy decision. Answer Hold release? Keeps the release paused until review.'
	);
});
