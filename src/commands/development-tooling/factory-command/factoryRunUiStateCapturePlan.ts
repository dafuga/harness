import {
	uiScreenshotPlanStates,
	uiScreenshotTargetKind
} from './factoryRunUiScreenshotProof';
import type { UiScreenshotGateTarget } from './factoryRunUiScreenshotProof.types';
import type { UiStateCaptureInput } from './factoryRunUiStateCapture.types';

export function failStateCapture(reason: string): never {
	throw Object.assign(new Error('TEST_FACTORY_FAILED: ' + reason), { code: 'TEST_FACTORY_FAILED' });
}

export function isRecord(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function resolveCaptureStates(input: UiStateCaptureInput): string[] {
	const extracted =
		input.planStates ?? (input.plan !== undefined ? uiScreenshotPlanStates(input.plan) : undefined);
	if (extracted === undefined) return ['default'];
	const states = [...new Set(extracted.map((s) => s.trim()).filter(Boolean))].sort();
	if (!states.length) {
		const label = input.targets[0]?.part ?? 'target';
		failStateCapture('Missing screenshot proof for ' + label + ' (no applicable plan states)');
	}
	return states;
}

export function planStateEntries(plan: unknown): Map<string, Record<string, unknown>> {
	const entries = new Map<string, Record<string, unknown>>();
	if (!isRecord(plan)) return entries;
	const raw = isRecord(plan['uiWiring']) ? plan['uiWiring']['states'] : plan['states'];
	if (!Array.isArray(raw)) return entries;
	for (const item of raw) {
		if (isRecord(item) && typeof item['name'] === 'string' && item['name'].trim()) {
			entries.set(item['name'].trim(), item);
		}
	}
	return entries;
}

function isEmptyChildPropValue(value: unknown): boolean {
	if (value === null || value === undefined) return true;
	if (typeof value === 'string') return value.trim() === '';
	if (Array.isArray(value)) return value.length === 0;
	return false;
}

export function isChildNotRenderedInState(
	target: UiScreenshotGateTarget,
	entry: Record<string, unknown> | undefined
): boolean {
	if (uiScreenshotTargetKind(target.path) !== 'component') return false;
	if (!entry) return false;
	const notApp = entry['notApplicableParts'];
	if (Array.isArray(notApp) && notApp.some((p) => p === target.part || p === target.path)) {
		return true;
	}
	if (!isRecord(entry['fixtureProps'])) return false;
	const props = entry['fixtureProps'][target.path];
	if (!isRecord(props)) return false;
	const values = Object.values(props);
	if (!values.length) return false;
	if (values.every((v) => v === null || v === undefined)) return true;
	const hasPageInFixture = Object.keys(entry['fixtureProps']).some(
		(p) => uiScreenshotTargetKind(p) === 'page'
	);
	return hasPageInFixture && values.every(isEmptyChildPropValue);
}

function planBindings(plan: unknown): Array<{ selector: string; component: string; prop?: string }> {
	if (!isRecord(plan)) return [];
	const raw = isRecord(plan['uiWiring']) ? plan['uiWiring']['bindings'] : plan['bindings'];
	if (!Array.isArray(raw)) return [];
	return raw
		.filter(
			(b): b is Record<string, unknown> =>
				isRecord(b) && typeof b['selector'] === 'string' && typeof b['component'] === 'string'
		)
		.map((b) => ({
			selector: String(b['selector']),
			component: String(b['component']),
			...(typeof b['prop'] === 'string' ? { prop: b['prop'] } : {})
		}));
}

function bindingMatchesSelector(bindingSelector: string, targetSelector: string): boolean {
	const want = targetSelector.trim();
	if (!want) return false;
	if (bindingSelector.trim() === want) return true;
	return bindingSelector.split(',').some((part) => part.trim() === want);
}

export function reachRawClicks(entry: Record<string, unknown> | undefined): unknown[] {
	const reach = entry && isRecord(entry['reach']) ? entry['reach'] : undefined;
	if (!reach) return [];
	if (Array.isArray(reach['clicks'])) return reach['clicks'];
	if (Array.isArray(reach['steps'])) return reach['steps'];
	return [];
}

function extractClickSelector(click: Record<string, unknown>): string {
	if (typeof click['selector'] === 'string') return click['selector'].trim();
	if (typeof click['click'] === 'string') return click['click'].trim();
	return '';
}

function extractAssertionSelectors(reach: Record<string, unknown>): string[] {
	const out: string[] = [];
	const keys = ['expectDisabledBefore', 'expectDisabledAfter', 'expectClosedAfter'] as const;
	for (const key of keys) {
		if (!Array.isArray(reach[key])) continue;
		for (const item of reach[key] as unknown[]) {
			if (typeof item === 'string' && item.trim()) out.push(item.trim());
		}
	}
	if (Array.isArray(reach['expectValuesAfter'])) {
		for (const item of reach['expectValuesAfter'] as unknown[]) {
			const sel = isRecord(item) && typeof item['selector'] === 'string' ? item['selector'].trim() : '';
			if (sel) out.push(sel);
		}
	}
	const focused = typeof reach['expectFocusedAfter'] === 'string' ? reach['expectFocusedAfter'].trim() : '';
	if (focused) out.push(focused);
	return out;
}

function selectorOwners(
	bindings: Array<{ selector: string; component: string; prop?: string }>,
	sel: string
): string[] {
	return [...new Set(bindings.filter((b) => bindingMatchesSelector(b.selector, sel)).map((b) => b.component))];
}

function assertionBelongsToTarget(
	bindings: Array<{ selector: string; component: string; prop?: string }>,
	reach: Record<string, unknown>,
	targetPath: string
): boolean {
	for (const sel of extractAssertionSelectors(reach)) {
		const owners = selectorOwners(bindings, sel);
		if (owners.length && !owners.includes(targetPath)) return false;
	}
	const action = isRecord(reach['action']) ? reach['action'] : undefined;
	const prop = action && typeof action['prop'] === 'string' ? action['prop'].trim() : '';
	if (prop) {
		const owners = [...new Set(bindings.filter((b) => b.prop === prop).map((b) => b.component))];
		if (owners.length && !owners.includes(targetPath)) return false;
	}
	return true;
}

/**
 * Determine whether a state's reach sequence applies to `target`.
 * Pages run reach steps for their own and child-owned selectors; child components run reach
 * only when every click selector and any bound assertion/action selector/prop is owned by them.
 */
export function resolveReachForTarget(
	plan: unknown,
	target: Pick<UiScreenshotGateTarget, 'part' | 'path'>,
	state: string,
	entry: Record<string, unknown> | undefined
): boolean {
	if (!entry || !isRecord(entry['reach'])) return false;
	const bindings = planBindings(plan);
	const selectors = reachRawClicks(entry)
		.filter((c): c is Record<string, unknown> => isRecord(c))
		.map(extractClickSelector)
		.filter(Boolean);
	if (!bindings.length) return true;
	const ownersPerSelector = selectors.map((sel) => ({ sel, owners: selectorOwners(bindings, sel) }));
	for (const { sel, owners } of ownersPerSelector) {
		if (!owners.length) {
			failStateCapture(
				`State "${state}" reach click selector "${sel}" is not owned by any component in uiWiring.bindings`
			);
		}
	}
	if (uiScreenshotTargetKind(target.path) === 'page') return true;
	return (
		ownersPerSelector.every(({ owners }) => owners.includes(target.path)) &&
		assertionBelongsToTarget(bindings, entry['reach'], target.path)
	);
}

export function buildStateFixture(
	input: UiStateCaptureInput,
	target: UiScreenshotGateTarget,
	state: string,
	entries: Map<string, Record<string, unknown>>
): Record<string, unknown> {
	const base = isRecord(input.visualFixture) ? input.visualFixture : {};
	const perState =
		isRecord(input.visualFixtures) && isRecord(input.visualFixtures[state])
			? input.visualFixtures[state]
			: {};
	const entry = entries.get(state);
	let planState: Record<string, unknown> | undefined;
	if (entry) {
		if (isRecord(entry['reach']) && !resolveReachForTarget(input.plan, target, state, entry)) {
			const { reach: _omitted, ...rest } = entry;
			planState = rest;
		} else {
			planState = { ...entry };
		}
	}
	return {
		...base,
		...perState,
		state,
		part: target.part,
		target: target.path,
		planSha256: input.planSha256,
		...(planState ? { planState } : {})
	};
}
