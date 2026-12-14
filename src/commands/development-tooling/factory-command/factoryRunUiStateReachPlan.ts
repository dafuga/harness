import {
	canonicalReachValue,
	normalizeStateReach,
	uiStateReachSchema
} from './factoryRunUiStateReachSchema';
import type { NormalizedStateReach, PlanReachInput } from './factoryRunUiStateReach.types';

const USER_ACTION_WHEN_RE =
	/\b(?:clicks?|selects?|chooses?|submits?|confirms?|confirmed|in\s+flight|accepts?|rejects?|toggles?|opens?|presses?|retries?|sends?)\b/i;

function splitSelectors(raw: string): string[] {
	return raw
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean);
}

function bindingSelectorSet(bindings: ReadonlyArray<{ selector?: string }>): Set<string> {
	const out = new Set<string>();
	for (const b of bindings) {
		if (typeof b.selector !== 'string') continue;
		out.add(b.selector.trim());
		for (const part of splitSelectors(b.selector)) out.add(part);
	}
	return out;
}

function selectorAllowed(selector: string, allowed: ReadonlySet<string>): boolean {
	const trimmed = selector.trim();
	if (allowed.has(trimmed)) return true;
	return splitSelectors(trimmed).some((part) => allowed.has(part));
}

function checkSelectorList(
	name: string,
	label: string,
	selectors: string[],
	allowed: ReadonlySet<string>,
	issues: string[]
): void {
	for (const sel of selectors) {
		if (!selectorAllowed(sel, allowed)) {
			issues.push(`State "${name}" reach ${label} selector "${sel}" is not declared in uiWiring.bindings`);
		}
	}
}

function validateDeclaredReach(
	name: string,
	reach: NormalizedStateReach,
	allowedSelectors: ReadonlySet<string>,
	actionProps: ReadonlySet<string>,
	issues: string[]
): void {
	checkSelectorList(
		name,
		'click',
		reach.clicks.map((c) => c.selector),
		allowedSelectors,
		issues
	);
	checkSelectorList(name, 'expectDisabledBefore', reach.expectDisabledBefore ?? [], allowedSelectors, issues);
	checkSelectorList(
		name,
		'expectValuesAfter',
		(reach.expectValuesAfter ?? []).map((c) => c.selector),
		allowedSelectors,
		issues
	);
	if (reach.action && !actionProps.has(reach.action.prop)) {
		issues.push(
			`State "${name}" reach action prop "${reach.action.prop}" is not declared as an action binding`
		);
	}
}

function checkDialogEscapeReach(
	plan: PlanReachInput,
	states: ReadonlyArray<Record<string, unknown>>,
	actionProps: ReadonlySet<string>,
	issues: string[]
): void {
	const hasDialogOrClose =
		(plan.kind === 'component' && (actionProps.has('close') || actionProps.has('onCancel'))) ||
		(Array.isArray(plan.design) &&
			plan.design.some((vp) => /role\s*=\s*["']dialog["']/i.test(vp.html ?? '')));
	if (!hasDialogOrClose || states.length === 0) return;
	const hasEscapeReach = states.some((st) => {
		if ('notApplicable' in st || !st.reach) return false;
		const parsed = uiStateReachSchema.safeParse(st.reach);
		if (!parsed.success) return false;
		return normalizeStateReach(parsed.data).clicks.some((c) => c.press === 'Escape');
	});
	if (!hasEscapeReach) {
		issues.push(
			'Dialog/closable component must declare a reach state with press: "Escape" proving Escape closes it and returns focus to its opener'
		);
	}
}

function checkSinglePlanState(
	st: Record<string, unknown>,
	populatedSig: string | undefined,
	allowedSelectors: ReadonlySet<string>,
	actionProps: ReadonlySet<string>,
	issues: string[]
): void {
	if ('notApplicable' in st) return;
	const name = typeof st.name === 'string' ? st.name : 'unknown';
	const when = typeof st.when === 'string' ? st.when : '';
	if (st.reach !== undefined) {
		const parsed = uiStateReachSchema.safeParse(st.reach);
		if (!parsed.success) {
			issues.push(`State "${name}" has invalid reach schema: ${parsed.error.issues[0]?.message ?? 'invalid'}`);
			return;
		}
		validateDeclaredReach(name, normalizeStateReach(parsed.data), allowedSelectors, actionProps, issues);
		return;
	}
	const sameFixture =
		populatedSig !== undefined &&
		Boolean(st.fixtureProps) &&
		typeof st.fixtureProps === 'object' &&
		canonicalReachValue(st.fixtureProps) === populatedSig;
	if (name !== 'populated' && sameFixture && USER_ACTION_WHEN_RE.test(when)) {
		issues.push(
			`State "${name}" describes a user action ("${when}") with identical fixtureProps to "populated" but defines no "reach" click/stub sequence`
		);
	}
}

/** Validate state.reach definitions and flag user-action states that duplicate populated without reach. */
export function planStateReachIssues(plan: PlanReachInput): string[] {
	const issues: string[] = [];
	const bindings = Array.isArray(plan.bindings) ? plan.bindings : [];
	const states = Array.isArray(plan.states) ? plan.states : [];
	const allowedSelectors = bindingSelectorSet(bindings);
	const actionProps = new Set(
		bindings.filter((b) => b.kind === 'action' && typeof b.prop === 'string').map((b) => b.prop!)
	);
	const populated = states.find((s) => s.name === 'populated' && !('notApplicable' in s));
	const populatedSig =
		populated && populated.fixtureProps && typeof populated.fixtureProps === 'object'
			? canonicalReachValue(populated.fixtureProps)
			: undefined;
	for (const st of states) checkSinglePlanState(st, populatedSig, allowedSelectors, actionProps, issues);
	checkDialogEscapeReach(plan, states, actionProps, issues);
	return issues;
}
