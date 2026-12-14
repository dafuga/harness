// @harness-uid u_kw7hf3onif
import { isPlainObject } from './uiWiringStateFixturesValue';

const ROUTE_OWNED_STATES = new Set(['loading', 'error', 'offline']);
const ROUTE_OWNED_REASON =
	'owned by the preview route, which shows loading, or error with Retry';
const STATUS_PROP_RE =
	/^(?:status|state|load(?:ing|State)|error(?:Message|Text)?|isLoading|isOffline|offline|phase|fetchState|viewState)$/i;

function hasStatusFieldProp(fieldsByComponent: Map<string, Set<string>>): boolean {
	for (const props of fieldsByComponent.values()) {
		for (const prop of props) {
			if (STATUS_PROP_RE.test(prop)) return true;
		}
	}
	return false;
}

function hasAnyFieldProp(fieldsByComponent: Map<string, Set<string>>): boolean {
	for (const props of fieldsByComponent.values()) {
		if (props.size > 0) return true;
	}
	return false;
}

function fieldsByComponentFromPlan(plan: Record<string, unknown>): Map<string, Set<string>> {
	const map = new Map<string, Set<string>>();
	const comps = Array.isArray(plan.components) ? plan.components : [];
	for (const comp of comps) {
		if (!isPlainObject(comp) || typeof comp.component !== 'string') continue;
		const set = map.get(comp.component) ?? new Set<string>();
		const fields = Array.isArray(comp.fields) ? comp.fields : [];
		for (const f of fields) {
			if (typeof f !== 'string') continue;
			const prop = f.split('->')[0]?.trim();
			if (prop) set.add(prop);
		}
		map.set(comp.component, set);
	}
	return map;
}

function canonicalTitlesFromStates(states: unknown[], override?: string): Map<string, string> {
	const titles = new Map<string, string>();
	const forced = override?.trim();
	const ordered = [
		...states.filter(
			(s) => isPlainObject(s) && typeof s.name === 'string' && s.name.trim().toLowerCase() === 'populated'
		),
		...states.filter(
			(s) =>
				isPlainObject(s) &&
				typeof s.name === 'string' &&
				s.name.trim().toLowerCase() !== 'populated' &&
				!ROUTE_OWNED_STATES.has(s.name.trim().toLowerCase())
		)
	];
	for (const s of ordered) {
		if (!isPlainObject(s) || (typeof s.notApplicable === 'string' && s.notApplicable.trim())) continue;
		if (!isPlainObject(s.fixtureProps)) continue;
		for (const [compPath, compProps] of Object.entries(s.fixtureProps)) {
			if (!isPlainObject(compProps) || typeof compProps.title !== 'string') continue;
			const t = forced || compProps.title.trim();
			if (t && !titles.has(compPath)) titles.set(compPath, t);
		}
	}
	return titles;
}

function normalizeFixtureEntry(
	stateName: string,
	lower: string,
	fixtureProps: Record<string, unknown>,
	canonicalTitles: Map<string, string>,
	changes: string[]
): Record<string, unknown> {
	const nextProps: Record<string, unknown> = {};
	for (const [compPath, rawCompProps] of Object.entries(fixtureProps)) {
		if (!isPlainObject(rawCompProps)) {
			nextProps[compPath] = rawCompProps;
			continue;
		}
		const compProps: Record<string, unknown> = { ...rawCompProps };
		const canonical = canonicalTitles.get(compPath);
		if (canonical && typeof compProps.title === 'string' && compProps.title.trim() !== canonical) {
			changes.push(`${stateName}:title("${compProps.title}"->"${canonical}")`);
			compProps.title = canonical;
		}
		if (lower === 'empty') {
			const isCard = /Card\.svelte$/i.test(compPath);
			for (const [prop, val] of Object.entries(compProps)) {
				if (Array.isArray(val) && val.length > 0) {
					compProps[prop] = [];
					changes.push(`empty:${prop}(${val.length}->0)`);
				} else if (isCard && isPlainObject(val)) {
					compProps[prop] = null;
					changes.push(`empty:${compPath.split('/').pop()}.${prop}(obj->null)`);
				}
			}
		}
		nextProps[compPath] = compProps;
	}
	return nextProps;
}

/**
 * Deterministically normalize a page plan's states without calling a model:
 * - Constant title across all applicable states (from populated).
 * - Route-owned loading/error/offline without a status prop -> notApplicable.
 * - Empty state clears non-empty list arrays to [] and card sample objects to null.
 */
export function normalizePlanStates<T extends Record<string, unknown>>(
	plan: T,
	options?: { canonicalTitle?: string }
): { plan: T; changes: string[] } {
	const changes: string[] = [];
	if (plan.kind === 'component' || !Array.isArray(plan.states)) return { plan, changes };
	const fieldsByComp = fieldsByComponentFromPlan(plan);
	const checkRouteOwned = hasAnyFieldProp(fieldsByComp) && !hasStatusFieldProp(fieldsByComp);
	const canonicalTitles = canonicalTitlesFromStates(plan.states, options?.canonicalTitle);
	const nextStates = plan.states.map((raw) => {
		if (!isPlainObject(raw)) return raw;
		if (typeof raw.notApplicable === 'string' && raw.notApplicable.trim()) return raw;
		const stateName = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : '(unnamed)';
		const lower = stateName.toLowerCase();
		if (checkRouteOwned && ROUTE_OWNED_STATES.has(lower)) {
			changes.push(`${stateName}->notApplicable`);
			return { name: stateName, notApplicable: ROUTE_OWNED_REASON };
		}
		if (!isPlainObject(raw.fixtureProps)) return raw;
		const fixtureProps = normalizeFixtureEntry(
			stateName,
			lower,
			raw.fixtureProps,
			canonicalTitles,
			changes
		);
		return { ...raw, fixtureProps };
	});
	return { plan: { ...plan, states: nextStates }, changes };
}

function sameFixtureProps(a: unknown, b: unknown): boolean {
	return isPlainObject(a) && isPlainObject(b) && JSON.stringify(a) === JSON.stringify(b);
}

function checkTitleConsistency(
	stateName: string,
	fixtureProps: Record<string, unknown>,
	titleByComponent: Map<string, { title: string; stateName: string }>,
	issues: string[]
): void {
	for (const [compPath, compProps] of Object.entries(fixtureProps)) {
		if (!isPlainObject(compProps) || typeof compProps.title !== 'string') continue;
		const title = compProps.title.trim();
		if (!title) continue;
		const first = titleByComponent.get(compPath);
		if (!first) {
			titleByComponent.set(compPath, { title, stateName });
		} else if (first.title !== title) {
			issues.push(
				`State "${stateName}" component "${compPath}" prop "title" ("${title}") must match "${first.title}" from state "${first.stateName}"; page title cannot change between states`
			);
		}
	}
}

/**
 * Enforce honest page states:
 * 1. PageHeading/component `title` must stay identical across all applicable states
 *    (no invented "Reminders (Loading)" / "(Empty)" / "(Error)" / "(Offline)" suffixes).
 * 2. On pages without a status/loading/error/offline input prop, `loading`, `error`, and
 *    `offline` must be marked `notApplicable` ("owned by the preview route, which shows
 *    loading, or error with Retry") rather than faking a failure with populated/identical inputs.
 * 3. Even when a page has a status input prop, a `loading`/`error`/`offline` state must not
 *    reuse the exact same `fixtureProps` as `populated`.
 */
export function stateHonestyIssues(
	plan: Record<string, unknown>,
	fieldsByComponent: Map<string, Set<string>>,
	issues: string[]
): void {
	const states = Array.isArray(plan.states) ? plan.states : [];
	const isPage = plan.kind !== 'component';
	const checkRouteOwned =
		isPage && hasAnyFieldProp(fieldsByComponent) && !hasStatusFieldProp(fieldsByComponent);
	const populatedProps = states.find(
		(s) =>
			isPlainObject(s) &&
			typeof s.name === 'string' &&
			s.name.trim().toLowerCase() === 'populated' &&
			!(typeof s.notApplicable === 'string' && s.notApplicable.trim())
	);
	const populatedFixtures = isPlainObject(populatedProps) ? populatedProps.fixtureProps : undefined;
	const titleByComponent = new Map<string, { title: string; stateName: string }>();

	for (const raw of states) {
		if (!isPlainObject(raw)) continue;
		const stateName =
			typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : '(unnamed)';
		if (typeof raw.notApplicable === 'string' && raw.notApplicable.trim()) continue;
		const isRouteOwnedState = ROUTE_OWNED_STATES.has(stateName.toLowerCase());
		if (checkRouteOwned && isRouteOwnedState) {
			issues.push(
				`State "${stateName}" has no status/error input prop on this page and must be marked notApplicable ("owned by the preview route, which shows loading, or error with Retry")`
			);
		} else if (isPage && isRouteOwnedState && sameFixtureProps(raw.fixtureProps, populatedFixtures)) {
			issues.push(
				`State "${stateName}" reuses the same fixtureProps as "populated"; a failure/loading state must supply distinct status inputs or be marked notApplicable`
			);
		}
		if (isPlainObject(raw.fixtureProps)) {
			checkTitleConsistency(stateName, raw.fixtureProps, titleByComponent, issues);
		}
	}
}
