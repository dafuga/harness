import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubPlanDetailDialogStageAndPlanningDetails from '../../../src/components/planning-collaboration/HubPlanDetailDialogStageAndPlanningDetails.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubPlanDetailDialogStageAndPlanningDetails shows its stage and planning details', () => {
	const first = render(HubPlanDetailDialogStageAndPlanningDetails, {
		props: { text: 'Stage 2 of 4 · Planning opens 12 Dec' }
	});
	expect(visibleText(first.body)).toBe('Stage 2 of 4 · Planning opens 12 Dec');

	const second = render(HubPlanDetailDialogStageAndPlanningDetails, {
		props: { text: 'Stage 1 of 3 · Planning not started' }
	});
	expect(visibleText(second.body)).toBe('Stage 1 of 3 · Planning not started');
});
