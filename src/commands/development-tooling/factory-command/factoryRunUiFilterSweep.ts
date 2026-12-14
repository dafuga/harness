// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import {
	orderFilterRulesForSweep,
	planFilterRuleIssues,
	resolvePlanFilterRules,
	verifyRenderedFilterEffect,
	type UiFilterRule
} from './uiWiringFilterRules';
import type { FilterablePlanLike } from './uiWiringFilterRules.types';

/** Resolve local filter rules from an in-memory build plan (approvedPlan or uiWiring); throws loudly if any local filter has no allowed values. */
export function resolveFilterRulesFromPlan(plan: unknown): UiFilterRule[] | undefined {
	if (!plan || typeof plan !== 'object' || Array.isArray(plan)) return undefined;
	const rec = plan as Record<string, unknown>;
	const wiring =
		rec.uiWiring && typeof rec.uiWiring === 'object' && !Array.isArray(rec.uiWiring)
			? (rec.uiWiring as FilterablePlanLike)
			: (rec as FilterablePlanLike);
	if (!Array.isArray(wiring.bindings) && !Array.isArray(wiring.filterRules)) return undefined;
	const ruleIssues = planFilterRuleIssues(wiring);
	if (ruleIssues.length) {
		throw Object.assign(new Error(`Filter rules check failed: ${ruleIssues.join('; ')}`), {
			code: 'PART_REVIEW_FAILED',
			stage: 'render'
		});
	}
	return resolvePlanFilterRules(wiring);
}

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

/** Match the active filterRule for a state from its reach clicks/steps, initialStatus/initialFilter/activeFilter prop, or explicit plan initial rule. Missing initial filter when no All (*) rule exists is a COMMAND_FAULT. */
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
	const rawInitial =
		typeof props?.initialStatus === 'string'
			? props.initialStatus
			: typeof props?.initialFilter === 'string'
				? props.initialFilter
				: typeof props?.activeFilter === 'string'
					? props.activeFilter
					: '';
	const initial = rawInitial.trim().toLowerCase();
	if (initial === 'all') return undefined;
	if (initial) {
		return filterRules.find(
			(r) => Array.isArray(r.allowedValues) && r.allowedValues.some((v) => v.toLowerCase() === initial)
		);
	}
	const explicitInitial = filterRules.find((r) => r.initial === true);
	if (explicitInitial) return explicitInitial;
	if (!filterRules.some((r) => r.allowedValues === '*')) {
		throw Object.assign(
			new Error(
				'COMMAND_FAULT: filterRules has no "All" (*) rule and no rule declares initial: true; name the initial filter in the plan.'
			),
			{ code: 'PART_REVIEW_FAILED', stage: 'input' }
		);
	}
	return undefined;
}

const LOCAL_FILTER_CONTROL_SELECTOR =
	'button[id^="pg-filter-"], button#pg-all, button#pg-pending, button#pg-history, button#pg-tracker, button#pg-claude, button[data-action^="filter"]';

/** Fail loudly if a page renders local filter controls but the tester request carried no filterRules. */
export async function detectUnruledFilterButtonsOnPage(page: Page, part: string): Promise<string[]> {
	const found = await page.locator(LOCAL_FILTER_CONTROL_SELECTOR).evaluateAll((els) =>
		els
			.filter((el) => el.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) ?? true)
			.map((el) => {
				const id = el.id ? `#${el.id}` : '';
				const act = el.getAttribute('data-action');
				return `${el.tagName.toLowerCase()}${id}${act ? `[data-action="${act}"]` : ''}`;
			})
	);
	if (!found.length) return [];
	return [
		`Page "${part}" renders local filter control(s) (${found.slice(0, 6).join(', ')}) but the tester request carried no filterRules; resolve filterRules from the build plan locally and pass them in the request.`
	];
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
