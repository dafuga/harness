// @harness-uid u_kw7hf3onif
import { planStateReachIssues } from './factoryRunUiStateReach';
import {
	collectComponentRegistry,
	plannedComponentList,
	scanDisplayRawIso,
	validateComponentFixtures,
	type ComponentRegistry
} from './uiWiringStateFixturesChecks';
import { canonicalJson, isPlainObject } from './uiWiringStateFixturesValue';
import { stateHonestyIssues } from './uiWiringStateHonesty';

const SCREENSHOT_STATE_KEYS = [
	'imageDataUri',
	'screenshot',
	'screenshots',
	'thumbnail',
	'thumbnails',
	'syntheticScreenshot'
];

function validateStateFixtureProps(
	target: { stateName: string; fixtureProps: Record<string, unknown>; reach?: unknown },
	registry: ComponentRegistry,
	seenByState: Map<string, string>,
	issues: string[]
): void {
	const { stateName, fixtureProps, reach } = target;
	for (const compPath of registry.registeredPaths) {
		if (!(compPath in fixtureProps)) {
			const fields = [...(registry.fieldsByComponent.get(compPath) ?? [])].sort();
			const hint = fields.length ? ` (required fields: ${fields.join(', ')})` : '';
			issues.push(
				`State "${stateName}" is missing fixtureProps for registered component "${compPath}"${hint}`
			);
		}
	}
	for (const [compPath, compProps] of Object.entries(fixtureProps)) {
		validateComponentFixtures({ stateName, compPath, compProps }, registry, issues);
	}
	const hasFields = [...registry.fieldsByComponent.values()].some((s) => s.size > 0);
	if (!hasFields) return;
	const signature = reach !== undefined ? canonicalJson({ fixtureProps, reach }) : canonicalJson(fixtureProps);
	const previous = seenByState.get(signature);
	if (previous) {
		issues.push(
			`State "${stateName}" reuses identical fixtureProps from state "${previous}"; provide distinct fixtureProps per state`
		);
		return;
	}
	seenByState.set(signature, stateName);
}

function validateStateEntry(
	state: unknown,
	registry: ComponentRegistry,
	seenByState: Map<string, string>,
	issues: string[]
): void {
	if (!isPlainObject(state)) {
		issues.push('Each state entry in plan.states must be an object');
		return;
	}
	const stateName =
		typeof state.name === 'string' && state.name.trim() ? state.name.trim() : '(unnamed)';
	for (const key of SCREENSHOT_STATE_KEYS) {
		if (key in state) {
			issues.push(
				`State "${stateName}" must not include synthetic screenshot field "${key}"; render real captures from fixtureProps`
			);
		}
	}
	if (typeof state.notApplicable === 'string' && state.notApplicable.trim()) return;
	if (!isPlainObject(state.fixtureProps)) {
		const expected = registry.registeredPaths.size ? ` (${plannedComponentList(registry)})` : '';
		issues.push(
			`State "${stateName}" must define fixtureProps as an object keyed by full Svelte target path${expected}`
		);
		return;
	}
	validateStateFixtureProps(
		{ stateName, fixtureProps: state.fixtureProps, ...(state.reach !== undefined ? { reach: state.reach } : {}) },
		registry,
		seenByState,
		issues
	);
}

/** Build the UIPlanFactory prompt instructing the model to emit typed state.fixtureProps. */
export function stateFixturePrompt(): string {
	return [
		'For every applicable state ({name,when,shows}, not notApplicable), return state.fixtureProps keyed first by the exact planned full Svelte target path from uiWiring.bindings (e.g. src/Component.svelte or packages/<pkg>/src/.../Component.svelte), then by exact Svelte prop name (valid identifier only, never a display label with ->).',
		'Include every actual planned component path from uiWiring.bindings in every applicable state (use {} if a planned component has no field props); never omit fixtureProps on an applicable state and never invent or include unregistered component paths (including a page file that has no bindings).',
		'Provide valid JSON fixture values typed for Svelte (strings, finite numbers, booleans, arrays, plain objects, or null) matching each field prop type.',
		'In an "empty" state, static page titles (ui-local) MUST keep the exact same value as populated (never invent "Reminders (Loading)" or "(Empty)" suffixes); only optional fields (subtitle, countLabel, item lists) are empty ("" or []). Exception: when PageHeading.title is data-bound to a record that is null in empty state (e.g. NeedsYouAnswer), use a neutral fallback title like "Question not found" instead of the populated record title.',
		'When a page has no status/loading/error/offline input prop, mark "loading", "error", and "offline" as notApplicable with reason "owned by the preview route, which shows loading, or error with Retry", keeping only populated and empty as applicable states (empty = empty list/null, no sample card, and a visible empty-state sentence in "shows" such as "No factories yet").',
		'In "populated" state, component lists with a preview field MUST include at least one item with preview: { scenario, state, viewport } (not all null), and ExplorerCaptureGallery.items / screenshots / previews MUST include a real image entry with a non-empty sha256 or url.',
		'Never include functions, callback expressions, action/route handlers, secrets, API keys, tokens, or synthetic screenshot data URIs in fixtureProps or state objects, and never add extra fields to state objects.',
		'Give every applicable state and registered component path its own distinct fixtureProps; never reuse identical fixtureProps across states.'
	].join('\n');
}

/** Validate state.fixtureProps across every applicable state and registered component path. */
export function stateFixtureIssues(plan: unknown): string[] {
	if (!isPlainObject(plan) || !Array.isArray(plan.states)) {
		return ['Plan must be an object with a states array'];
	}
	if (!plan.states.length) {
		return ['Plan must define at least one state in plan.states'];
	}
	const issues: string[] = [];
	const registry = collectComponentRegistry(plan, issues);
	const seenByState = new Map<string, string>();
	for (const state of plan.states) {
		validateStateEntry(state, registry, seenByState, issues);
		if (isPlainObject(state) && !state.notApplicable && isPlainObject(state.fixtureProps)) {
			scanDisplayRawIso(state.fixtureProps, String(state.name ?? 'unknown'), '', issues);
		}
	}
	stateHonestyIssues(plan, registry.fieldsByComponent, issues);
	issues.push(
		...planStateReachIssues(
			plan as {
				bindings?: ReadonlyArray<{ kind?: string; prop?: string; selector?: string }>;
				states?: ReadonlyArray<Record<string, unknown>>;
			}
		)
	);
	return issues;
}
