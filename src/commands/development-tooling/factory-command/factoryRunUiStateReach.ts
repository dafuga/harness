// @harness-uid u_kw7hf3onif
// Typed interaction reach sequences for plan states that share fixtureProps with
// populated (e.g. selected, confirming, sending, sent, failed). Replays planned
// binding clicks with deterministic action stubs (never real network requests)
// and verifies action call counts, payload keys, and pre-click disabled state.
import type { Page } from '@playwright/test';
import {
	normalizeStateReach,
	plannerStateReachSchema,
	uiStateReachActionSchema,
	uiStateReachClickSchema,
	uiStateReachSchema,
	uiStateReachValueCheckSchema
} from './factoryRunUiStateReachSchema';
import { planStateReachIssues } from './factoryRunUiStateReachPlan';
import { assertDisabledSelectors, runReachStep } from './factoryRunUiStateReachSteps';
import {
	assertClosedAfter,
	assertFocusedAfter,
	assertReachActionCalls,
	assertSuccessVisibleChange,
	assertValuesAfter,
	isSuccessStateName,
	readVisibleRootText
} from './factoryRunUiStateReachAssert';
import type { UiStateReach } from './factoryRunUiStateReach.types';

export {
	normalizeStateReach,
	planStateReachIssues,
	plannerStateReachSchema,
	uiStateReachActionSchema,
	uiStateReachClickSchema,
	uiStateReachSchema,
	uiStateReachValueCheckSchema
};
export type {
	NormalizedStateReach,
	UiStateReach,
	UiStateReachAction,
	UiStateReachClick
} from './factoryRunUiStateReach.types';

/**
 * Execute a state's reach sequence on the mounted page before screenshot capture.
 * Asserts pre-click disabled selectors, replays clicks (including doubleClick),
 * and checks exact action call count and payload keys.
 */
export async function executeStateReach(
	page: Page,
	part: string,
	state: string,
	rawReach: UiStateReach
): Promise<void> {
	const reach = normalizeStateReach(rawReach);
	const rootSel = `[data-part="${part.replaceAll('"', '\\"')}"]`;

	if (reach.expectDisabledBefore?.length) {
		await assertDisabledSelectors(
			page,
			rootSel,
			state,
			reach.expectDisabledBefore,
			'pre-check',
			'must be disabled before a selection'
		);
	}
	const checkSuccessVisible = isSuccessStateName(state) && reach.clicks.length > 0;
	const beforeText = checkSuccessVisible ? await readVisibleRootText(page, rootSel) : undefined;
	for (let stepIdx = 0; stepIdx < reach.clicks.length; stepIdx += 1) {
		await runReachStep(page, rootSel, state, stepIdx, reach.clicks[stepIdx]);
	}
	await assertReachActionCalls(page, state, reach);
	if (checkSuccessVisible && beforeText !== undefined) {
		await assertSuccessVisibleChange(page, rootSel, state, beforeText);
	}
	if (reach.expectDisabledAfter?.length) {
		await assertDisabledSelectors(
			page,
			rootSel,
			state,
			reach.expectDisabledAfter,
			'post-disabled',
			'must be disabled after interaction'
		);
	}
	if (reach.expectValuesAfter?.length) {
		await assertValuesAfter(page, rootSel, state, reach.expectValuesAfter);
	}
	if (reach.expectClosedAfter?.length) {
		await assertClosedAfter(page, rootSel, state, reach.expectClosedAfter);
	}
	if (reach.expectFocusedAfter) {
		await assertFocusedAfter(page, rootSel, state, reach.expectFocusedAfter);
	}
}
