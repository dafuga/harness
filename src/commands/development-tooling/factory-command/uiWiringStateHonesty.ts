// @harness-uid u_kw7hf3onif
import { isPlainObject } from './uiWiringStateFixturesValue';

const ROUTE_OWNED_STATES = new Set(['loading', 'error', 'offline']);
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
