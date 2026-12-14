// @harness-uid u_kw7hf3onif
import { SVELTE_PATH_RE } from './uiWiringGuard';
import { canonicalJson, isPlainObject, validateFixtureValue } from './uiWiringStateFixturesValue';
import { planStateReachIssues } from './factoryRunUiStateReach';
import { stateHonestyIssues } from './uiWiringStateHonesty';

const PROP_NAME_RE = /^[A-Za-z_$][\w$]{0,79}$/;
const FORBIDDEN_PROPS = new Set(['constructor', 'prototype', '__proto__']);
const SCREENSHOT_STATE_KEYS = [
	'imageDataUri',
	'screenshot',
	'screenshots',
	'thumbnail',
	'thumbnails',
	'syntheticScreenshot'
];

interface ComponentRegistry {
	registeredPaths: Set<string>;
	fieldsByComponent: Map<string, Set<string>>;
	uiLocalFieldsByComponent: Map<string, Set<string>>;
	actionsByComponent: Map<string, Set<string>>;
}

const UI_LOCAL_FIXED_COUNT_RE =
	/\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(?:tasks?|agents?|projects?|plans?|runs?|reminders?|requests?|items?|apps?)\b/i;
const UI_LOCAL_WEEKDAY_RE =
	/\b(?:Mon|Tue|Tues|Wed|Thu|Thur|Thurs|Fri|Sat|Sun|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b/;
const UI_LOCAL_DATE_RE =
	/\b(?:\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\s+\d{1,2})\b/i;

function addSetEntry(map: Map<string, Set<string>>, key: string, value: string): void {
	const set = map.get(key) ?? new Set<string>();
	set.add(value);
	map.set(key, set);
}

function addStringProps(map: Map<string, Set<string>>, comp: string, list: unknown): void {
	if (!Array.isArray(list)) return;
	for (const item of list) {
		if (typeof item === 'string') addSetEntry(map, comp, item.split(' -> ')[0]);
	}
}

function collectBindings(bindings: unknown, registry: ComponentRegistry): void {
	if (!Array.isArray(bindings)) return;
	for (const b of bindings) {
		if (!isPlainObject(b) || typeof b.component !== 'string') continue;
		registry.registeredPaths.add(b.component);
		if (typeof b.prop !== 'string') continue;
		if (b.kind === 'field') {
			addSetEntry(registry.fieldsByComponent, b.component, b.prop);
			if (b.factory === 'ui-local') addSetEntry(registry.uiLocalFieldsByComponent, b.component, b.prop);
		} else if (b.kind === 'action' || b.kind === 'route')
			addSetEntry(registry.actionsByComponent, b.component, b.prop);
	}
}

function collectComponentRegistry(
	plan: Record<string, unknown>,
	issues: string[]
): ComponentRegistry {
	const registry: ComponentRegistry = {
		registeredPaths: new Set<string>(),
		fieldsByComponent: new Map<string, Set<string>>(),
		uiLocalFieldsByComponent: new Map<string, Set<string>>(),
		actionsByComponent: new Map<string, Set<string>>()
	};
	for (const entry of Array.isArray(plan.components) ? plan.components : []) {
		if (!isPlainObject(entry) || typeof entry.component !== 'string') continue;
		registry.registeredPaths.add(entry.component);
		addStringProps(registry.fieldsByComponent, entry.component, entry.fields);
		addStringProps(registry.actionsByComponent, entry.component, entry.actions);
	}
	collectBindings(plan.bindings, registry);
	for (const comp of registry.registeredPaths) {
		if (!SVELTE_PATH_RE.test(comp)) {
			issues.push(
				`Registered component "${comp}" must be a full Svelte target path (e.g. src/Component.svelte)`
			);
		}
	}
	return registry;
}

function validateComponentProps(
	target: { stateName: string; compPath: string; compProps: Record<string, unknown> },
	registry: ComponentRegistry,
	issues: string[]
): void {
	const { stateName, compPath, compProps } = target;
	const context = `State "${stateName}" component "${compPath}"`;
	const actions = registry.actionsByComponent.get(compPath);
	for (const [propName, propVal] of Object.entries(compProps)) {
		if (!PROP_NAME_RE.test(propName) || FORBIDDEN_PROPS.has(propName)) {
			issues.push(`${context} has invalid Svelte prop name "${propName}"`);
		}
		if (actions?.has(propName)) {
			issues.push(`${context} must not include action/route handler "${propName}" in fixtureProps`);
		}
		validateFixtureValue(propVal, `${context} prop "${propName}"`, issues);
		if (
			typeof propVal === 'string' &&
			registry.uiLocalFieldsByComponent.get(compPath)?.has(propName) &&
			(UI_LOCAL_FIXED_COUNT_RE.test(propVal) ||
				UI_LOCAL_WEEKDAY_RE.test(propVal) ||
				UI_LOCAL_DATE_RE.test(propVal))
		) {
			issues.push(
				`${context} ui-local prop "${propName}" contains fixed count/date/weekday text ("${propVal.slice(0, 40)}"); use a timeless description without hardcoded counts or dates`
			);
		}
		if (
			stateName.toLowerCase() === 'empty' &&
			propName === 'title' &&
			typeof propVal === 'string' &&
			!propVal.trim()
		) {
			issues.push(
				`${context} prop "title" must keep a non-empty value in an empty state (only optional fields like subtitle, countLabel, or item lists may be empty)`
			);
		}
	}
	for (const fieldProp of registry.fieldsByComponent.get(compPath) ?? []) {
		if (!(fieldProp in compProps)) {
			issues.push(`${context} is missing fixture value for field prop "${fieldProp}"`);
		}
	}
}

function plannedList(registry: ComponentRegistry): string {
	return registry.registeredPaths.size
		? `planned components: ${[...registry.registeredPaths].sort().join(', ')}`
		: 'no planned components registered';
}

function validateComponentFixtures(
	target: { stateName: string; compPath: string; compProps: unknown },
	registry: ComponentRegistry,
	issues: string[]
): void {
	const { stateName, compPath, compProps } = target;
	if (!SVELTE_PATH_RE.test(compPath)) {
		issues.push(
			`State "${stateName}" fixtureProps key "${compPath}" must be a full Svelte target path (e.g. src/Component.svelte)`
		);
	}
	if (!registry.registeredPaths.has(compPath)) {
		issues.push(
			`State "${stateName}" fixtureProps references unregistered component "${compPath}" (${plannedList(registry)})`
		);
	}
	if (!isPlainObject(compProps)) {
		issues.push(
			`State "${stateName}" fixtureProps for "${compPath}" must be a plain object keyed by exact prop name`
		);
		return;
	}
	validateComponentProps({ stateName, compPath, compProps }, registry, issues);
}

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
		const expected = registry.registeredPaths.size ? ` (${plannedList(registry)})` : '';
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

const DISPLAY_TEXT_FIXTURE_KEYS = new Set([
	'caption',
	'note',
	'label',
	'subtitle',
	'summary',
	'description',
	'text',
	'title'
]);
const RAW_ISO_DISPLAY_RE =
	/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})\b/;

function scanDisplayRawIso(
	value: unknown,
	stateName: string,
	path: string,
	issues: string[]
): void {
	if (!value || typeof value !== 'object') return;
	if (Array.isArray(value)) {
		value.forEach((item, idx) => scanDisplayRawIso(item, stateName, `${path}[${idx}]`, issues));
		return;
	}
	for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
		const nextPath = path ? `${path}.${key}` : key;
		if (typeof entry === 'string' && DISPLAY_TEXT_FIXTURE_KEYS.has(key)) {
			const match = RAW_ISO_DISPLAY_RE.exec(entry);
			if (match) {
				issues.push(
					`State "${stateName}" display fixture field ${nextPath} contains raw ISO date "${match[0]}"; format dates into human-readable text before storing display strings`
				);
			}
			continue;
		}
		if (entry && typeof entry === 'object') scanDisplayRawIso(entry, stateName, nextPath, issues);
	}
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
