import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubAgentsDialogNeedsYouDecisionActions from '../../../src/components/planning-collaboration/HubAgentsDialogNeedsYouDecisionActions.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubAgentsDialogNeedsYouDecisionActions shows its design', () => {
	const { body } = render(HubAgentsDialogNeedsYouDecisionActions, {
		props: { approveLabel: 'Approve Sat 09:00', notYetLabel: 'Not yet' }
	});
	expect(visibleText(body)).toBe('Approve Sat 09:00 Not yet');
});

test('HubAgentsDialogNeedsYouDecisionActions renders the labels it is given', () => {
	const { body } = render(HubAgentsDialogNeedsYouDecisionActions, {
		props: { approveLabel: 'Confirm rollout Tue 14:00', notYetLabel: 'Later' }
	});
	expect(visibleText(body)).toBe('Confirm rollout Tue 14:00 Later');
});
