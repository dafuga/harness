import { SVELTE_PATH_RE } from './uiWiringGuard';
import { isPlainObject, validateFixtureValue } from './uiWiringStateFixturesValue';

const PROP_NAME_RE = /^[A-Za-z_$][\w$]{0,79}$/;
const FORBIDDEN_PROPS = new Set(['constructor', 'prototype', '__proto__']);

export interface ComponentRegistry {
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

export function collectComponentRegistry(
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

export function plannedComponentList(registry: ComponentRegistry): string {
	return registry.registeredPaths.size
		? `planned components: ${[...registry.registeredPaths].sort().join(', ')}`
		: 'no planned components registered';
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
			propName !== 'rangeLabel' &&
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

export function validateComponentFixtures(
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
			`State "${stateName}" fixtureProps references unregistered component "${compPath}" (${plannedComponentList(registry)})`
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

const DISPLAY_TEXT_FIXTURE_KEYS = new Set([
	'caption', 'note', 'label', 'subtitle', 'summary', 'description', 'text', 'title'
]);
const RAW_ISO_DISPLAY_RE =
	/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})\b/;

export function scanDisplayRawIso(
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
