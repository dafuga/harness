// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import {
	orderFilterRulesForSweep,
	verifyRenderedFilterEffect,
	type UiFilterRule
} from './uiWiringFilterRules';

/** Click every filter button (narrowing first, All last) and verify matching/excluded rows + empty text. */
export async function sweepFilterButtonsOnPage(
	page: Page,
	props: Record<string, unknown>,
	filterRules: readonly UiFilterRule[],
	reloadUrl: string
): Promise<string[]> {
	const issues: string[] = [];
	for (const rule of orderFilterRulesForSweep(filterRules)) {
		const rawRows = props[rule.collectionProp];
		if (!Array.isArray(rawRows)) continue;
		const btn = page.locator(rule.selector).first();
		if ((await btn.count()) === 0) {
			issues.push(`Filter button ${rule.selector} (${rule.actionProp}) is missing from rendered page.`);
			continue;
		}
		await btn.click({ timeout: 4000 });
		await page.waitForTimeout(80);
		const textAfter = await page.evaluate(() => document.body.innerText ?? '');
		issues.push(...verifyRenderedFilterEffect(textAfter, rawRows as Record<string, unknown>[], rule));
	}
	await page.goto(reloadUrl, { waitUntil: 'load', timeout: 15000 }).catch(() => {});
	return issues;
}

/** Match the active filterRule for a state from its reach clicks/steps or initialStatus/initialFilter prop. */
export function matchFilterRuleForState(
	filterRules: readonly UiFilterRule[],
	reach?: { clicks?: readonly { selector?: string }[]; steps?: readonly { click?: string }[] },
	props?: Record<string, unknown>
): UiFilterRule | undefined {
	if (!filterRules.length) return undefined;
	const last =
		reach?.clicks?.[reach.clicks.length - 1]?.selector ??
		reach?.steps?.[reach.steps.length - 1]?.click;
	if (last) return filterRules.find((r) => r.selector === last);
	const initial =
		typeof props?.initialStatus === 'string'
			? props.initialStatus.trim().toLowerCase()
			: typeof props?.initialFilter === 'string'
				? props.initialFilter.trim().toLowerCase()
				: '';
	if (!initial || initial === 'all') return undefined;
	return filterRules.find(
		(r) => Array.isArray(r.allowedValues) && r.allowedValues.some((v) => v.toLowerCase() === initial)
	);
}

/** Verify the rendered DOM matches the active filterRule after reach/mount. */
export async function verifyActiveFilterOnPage(
	page: Page,
	props: Record<string, unknown>,
	filterRule: UiFilterRule
): Promise<string[]> {
	const rawRows = props[filterRule.collectionProp];
	if (!Array.isArray(rawRows)) return [];
	const renderedText = await page.evaluate(() => document.body.innerText ?? '');
	return verifyRenderedFilterEffect(renderedText, rawRows as Record<string, unknown>[], filterRule);
}
