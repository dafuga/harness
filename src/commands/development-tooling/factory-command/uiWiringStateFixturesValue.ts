import { SVELTE_PATH_RE } from './uiWiringGuard';

const FUNC_STRING_RE = /^\s*(?:\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>|function\s*\()/;
const DATA_IMAGE_RE = /^data:image\//i;
const PROP_NAME_RE = /^[A-Za-z_$][\w$]{0,79}$/;
const FORBIDDEN_PROPS = new Set(['constructor', 'prototype', '__proto__']);
const INFER_OUTPUT_KEY = 'infer-data output: non-visual data and behaviour needs';
const SECRET_KEY_RE =
	/^(?:api[_-]?key|secret|secret[_-]?key|password|passwd|private[_-]?key|access[_-]?token|refresh[_-]?token|auth[_-]?token|bearer[_-]?token|client[_-]?secret|signing[_-]?key)$/i;
const SECRET_VALUE_RE =
	/(?:AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9_-]{20,}|sk_live_[A-Za-z0-9]{16,}|xox[baprs]-[A-Za-z0-9-]+|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|Bearer\s+[A-Za-z0-9._-]{20,})/;
function disallowedPersonNameRe(): RegExp | undefined {
	const raw = process.env.HARNESS_DISALLOWED_PERSON_NAMES?.trim();
	if (!raw) return undefined;
	const parts = raw
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean)
		.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'));
	return parts.length ? new RegExp(`\\b(?:${parts.join('|')})\\b`, 'gi') : undefined;
}

/** Replace configured real person names in sample fixture data with "Sam Example". */
export function sanitizeSamplePersonNames<T>(value: T): T {
	const re = disallowedPersonNameRe();
	if (!re) return value;
	if (typeof value === 'string') return value.replace(re, 'Sam Example') as T;
	if (Array.isArray(value)) return value.map((item) => sanitizeSamplePersonNames(item)) as T;
	if (isPlainObject(value)) {
		const out: Record<string, unknown> = {};
		for (const [k, v] of Object.entries(value)) out[k] = sanitizeSamplePersonNames(v);
		return out as T;
	}
	return value;
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const proto = Object.getPrototypeOf(value);
	return proto === Object.prototype || proto === null;
}

function validateStringFixture(value: string, label: string, issues: string[]): void {
	const propKey = label.split('"').at(-2) ?? '';
	if (FUNC_STRING_RE.test(value)) issues.push(`${label} must not contain a function expression`);
	if (DATA_IMAGE_RE.test(value))
		issues.push(`${label} must not contain a synthetic screenshot data URI`);
	if (SECRET_VALUE_RE.test(value) || (SECRET_KEY_RE.test(propKey) && value.trim().length > 0)) {
		issues.push(`${label} appears to contain a secret or credential; use safe JSON fixture data`);
	}
	const disallowedRe = disallowedPersonNameRe();
	if (disallowedRe && disallowedRe.test(value)) {
		issues.push(`${label} must not contain a real person's name; use "Sam Example"`);
	}
	if (
		/^(?:name|owner|ownerName|agentName|requester|assignee)$/i.test(propKey) &&
		/^[A-Za-z]\.?$/.test(value.trim())
	) {
		issues.push(`${label} must not be a single-letter placeholder ("${value.trim()}"); use a full made-up name like "Sam Example"`);
	}
}

function reportInvalidFixtureType(value: unknown, label: string, issues: string[]): void {
	if (typeof value === 'function') {
		issues.push(`${label} must be a JSON value, not a function`);
		return;
	}
	if (value === undefined || typeof value === 'symbol' || typeof value === 'bigint') {
		issues.push(`${label} must be a valid JSON value (got ${typeof value})`);
		return;
	}
	issues.push(`${label} must be a plain JSON object`);
}

export function validateFixtureValue(
	value: unknown,
	label: string,
	issues: string[],
	depth = 0
): void {
	if (depth > 16) {
		issues.push(`${label} exceeds maximum JSON nesting depth`);
		return;
	}
	if (value === null || typeof value === 'boolean') return;
	if (typeof value === 'number') {
		if (!Number.isFinite(value)) issues.push(`${label} must be a finite number`);
		return;
	}
	if (typeof value === 'string') {
		validateStringFixture(value, label, issues);
		return;
	}
	if (Array.isArray(value)) {
		value.forEach((item, i) => validateFixtureValue(item, `${label}[${i}]`, issues, depth + 1));
		return;
	}
	if (!isPlainObject(value)) {
		reportInvalidFixtureType(value, label, issues);
		return;
	}
	Object.entries(value).forEach(([k, v]) =>
		validateFixtureValue(v, `${label} -> "${k}"`, issues, depth + 1)
	);
}

export function canonicalJson(value: unknown): string {
	if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
	if (isPlainObject(value)) {
		const keys = Object.keys(value).sort();
		return '{' + keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',') + '}';
	}
	return JSON.stringify(value);
}

/** A static route takes no data props. Never supply fields for dynamic components. */
export function withStaticRouteFixtures<T extends { name: string }>(
	states: T[],
	bindings: { component: string; kind: string }[]
): T[] {
	const routes = new Set(bindings.filter((b) => b.kind === 'route').map((b) => b.component));
	for (const row of bindings) if (row.kind !== 'route') routes.delete(row.component);
	if (!routes.size) return states;
	const empty = Object.fromEntries([...routes].map((path) => [path, {}]));
	return states.map((state) => {
		if (!('fixtureProps' in state) || !isPlainObject(state.fixtureProps)) return state;
		return { ...state, fixtureProps: { ...empty, ...state.fixtureProps } };
	});
}

function parseRawWiring(result: Record<string, unknown>): {
	wiring?: Record<string, unknown>;
	error?: string;
} {
	const raw = INFER_OUTPUT_KEY in result ? result[INFER_OUTPUT_KEY] : result;
	let parsed: unknown = raw;
	if (typeof raw === 'string') {
		try {
			parsed = JSON.parse(raw);
		} catch (err) {
			const msg = err instanceof Error ? err.message : 'invalid JSON';
			return { error: `Raw infer-data output is not valid JSON (${msg})` };
		}
	}
	if (!isPlainObject(parsed)) {
		return { error: 'Raw infer-data output must be a JSON object with {needs,uiWiring}' };
	}
	const dataNeeds = isPlainObject(parsed.dataNeeds) ? parsed.dataNeeds : undefined;
	const wiring = isPlainObject(parsed.uiWiring)
		? parsed.uiWiring
		: dataNeeds && isPlainObject(dataNeeds.uiWiring)
			? dataNeeds.uiWiring
			: undefined;
	return wiring
		? { wiring }
		: { error: 'Raw infer-data JSON is missing uiWiring object with bindings and states' };
}

function inspectRawComponentProps(
	stateName: string,
	compPath: string,
	compProps: unknown,
	issues: string[]
): void {
	if (!SVELTE_PATH_RE.test(compPath))
		issues.push(
			`Raw state "${stateName}" fixtureProps key "${compPath}" must be a full Svelte target path (e.g. src/Component.svelte)`
		);
	if (!isPlainObject(compProps)) {
		issues.push(
			`Raw state "${stateName}" fixtureProps for "${compPath}" must be a plain object keyed by exact prop name`
		);
		return;
	}
	for (const [propName, propVal] of Object.entries(compProps)) {
		if (!PROP_NAME_RE.test(propName) || FORBIDDEN_PROPS.has(propName))
			issues.push(
				`Raw state "${stateName}" component "${compPath}" has invalid Svelte prop name "${propName}"`
			);
		validateFixtureValue(propVal, `Raw state "${stateName}" component "${compPath}" prop "${propName}"`, issues);
	}
}

function inspectRawState(state: unknown, issues: string[]): void {
	if (!isPlainObject(state)) {
		issues.push('Raw uiWiring.states contains a non-object entry');
		return;
	}
	const name = typeof state.name === 'string' && state.name.trim() ? state.name.trim() : '(unnamed)';
	if (typeof state.notApplicable === 'string' && state.notApplicable.trim()) return;
	const hasWhen = typeof state.when === 'string' && state.when.trim().length > 0;
	const hasShows = typeof state.shows === 'string' && state.shows.trim().length > 0;
	if (!hasWhen || !hasShows)
		issues.push(`Raw state "${name}" must include non-empty when and shows (or notApplicable)`);
	if (state.fixtureProps === undefined) return;
	if (!isPlainObject(state.fixtureProps)) {
		issues.push(`Raw state "${name}" fixtureProps must be a plain object keyed by full Svelte target path`);
		return;
	}
	for (const [compPath, compProps] of Object.entries(state.fixtureProps))
		inspectRawComponentProps(name, compPath, compProps, issues);
}

/** Surface exact schema/fixture errors from raw infer-data output before fallback hides them. */
export function rawFixtureDiagnostics(result: Record<string, unknown>): string[] {
	const { wiring, error } = parseRawWiring(result);
	if (error) return [error];
	if (!wiring || !Array.isArray(wiring.states))
		return ['Raw uiWiring.states must be an array of state objects'];
	const issues: string[] = [];
	for (const state of wiring.states) inspectRawState(state, issues);
	return issues;
}

export type FixtureTargetSummary = { path: string; fields: string[]; actions: string[] };
type BindingLike = { kind: string; selector: string; label: string; component: string; prop: string; factory: string; step: string; port: string; route?: string; apiRequest?: string };

/** Extract planned component paths with their required fields and forbidden actions. */
export function plannedFixtureTargets(
	plan: {
		components?: { component: string; fields: string[]; actions: string[] }[];
		bindings: { component: string; kind: string; prop: string }[];
	},
	fallbackTargets?: FixtureTargetSummary[]
): FixtureTargetSummary[] {
	if (plan.components?.length) {
		return plan.components.map((c) => ({
			path: c.component,
			fields: c.fields.map((f) => f.split(' -> ')[0]),
			actions: c.actions.map((a) => a.split(' -> ')[0])
		}));
	}
	const paths = [...new Set(plan.bindings.map((b) => b.component))];
	if (!paths.length && fallbackTargets?.length) return fallbackTargets;
	return paths.map((path) => ({
		path,
		fields: plan.bindings.filter((b) => b.component === path && b.kind === 'field').map((b) => b.prop),
		actions: plan.bindings.filter((b) => b.component === path && b.kind !== 'field').map((b) => b.prop)
	}));
}

export function pinnedBindingRows(bindings: readonly BindingLike[]) {
	return bindings.map(({ kind, selector, label, component, prop, factory, step, port, route, apiRequest }) => ({
		kind, selector, label, component, prop, factory, step, port,
		...(route ? { route } : {}),
		...(apiRequest ? { apiRequest } : {})
	}));
}
