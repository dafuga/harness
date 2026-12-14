// @harness-uid u_kw7hf3onif
import { isPlainObject } from './uiWiringStateFixturesValue';

const ROUTE_OWNED_STATES = new Set(['loading', 'error', 'offline']);
const ROUTE_OWNED_REASON =
	'owned by the preview route, which shows loading, or error with Retry';
const STATUS_PROP_RE =
	/^(?:status|state|load(?:ing|State)|error(?:Message|Text)?|isLoading|isOffline|offline|phase|fetchState|viewState)$/i;
const EMPTY_SENTENCE_RE =
	/\b(?:no\s+[a-z][a-z\s]{1,24}\s+(?:yet|found|due|available|recorded|scheduled|running|selected|waiting|pending)|nothing\s+(?:here|yet|to\s+show|needs\s+you|waiting|pending)|no\s+longer\s+open|not\s+found|empty[- ]state\s+(?:message|notice|sentence)|status\s+or\s+error\s+notice)\b/i;

function hasStatusFieldProp(fieldsByComponent: Map<string, Set<string>>): boolean {
	return [...fieldsByComponent.values()].some((props) => [...props].some((p) => STATUS_PROP_RE.test(p)));
}

function hasAnyFieldProp(fieldsByComponent: Map<string, Set<string>>): boolean {
	return [...fieldsByComponent.values()].some((props) => props.size > 0);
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

const SINGLE_LETTER_NAME_KEY = /^(?:name|owner|ownerName|agent|agentName|assignedAgent|requester|assignee)$/i;

function fixShortNames(val: unknown, stateName: string, changes: string[]): unknown {
	if (Array.isArray(val)) return val.map((item) => fixShortNames(item, stateName, changes));
	if (!isPlainObject(val)) return val;
	const out: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(val)) {
		if (typeof v === 'string' && SINGLE_LETTER_NAME_KEY.test(k) && /^[A-Za-z]\.?$/.test(v.trim())) {
			changes.push(`${stateName}:${k}("${v}"->"Sam Example")`);
			out[k] = 'Sam Example';
		} else out[k] = fixShortNames(v, stateName, changes);
	}
	return out;
}

function dataBoundTitleComponents(plan: Record<string, unknown>): Set<string> {
	const out = new Set<string>();
	const bindings = Array.isArray(plan.bindings) ? plan.bindings : [];
	for (const b of bindings) {
		if (!isPlainObject(b)) continue;
		if (
			b.kind === 'field' &&
			b.prop === 'title' &&
			typeof b.component === 'string' &&
			typeof b.factory === 'string' &&
			b.factory !== 'ui-local' &&
			b.factory !== 'route'
		) {
			out.add(b.component);
		}
	}
	return out;
}

function normalizeFixtureEntry(
	stateName: string,
	lower: string,
	fixtureProps: Record<string, unknown>,
	canonicalTitles: Map<string, string>,
	dataBoundTitles: Set<string>,
	changes: string[]
): Record<string, unknown> {
	const nextProps: Record<string, unknown> = {};
	for (const [compPath, rawCompProps] of Object.entries(fixtureProps)) {
		if (!isPlainObject(rawCompProps)) {
			nextProps[compPath] = rawCompProps;
			continue;
		}
		const compProps = fixShortNames(rawCompProps, stateName, changes) as Record<string, unknown>;
		const canonical = canonicalTitles.get(compPath);
		const allowEmptyFallbackTitle = lower === 'empty' && dataBoundTitles.has(compPath);
		if (
			canonical &&
			!allowEmptyFallbackTitle &&
			typeof compProps.title === 'string' &&
			compProps.title.trim() !== canonical
		) {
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

/** Deterministically normalize page plan states (titles, short names, route-owned failures, empty arrays/cards). */
export function normalizePlanStates<T extends Record<string, unknown>>(
	plan: T,
	options?: { canonicalTitle?: string }
): { plan: T; changes: string[] } {
	const changes: string[] = [];
	if (plan.kind === 'component' || !Array.isArray(plan.states)) return { plan, changes };
	const fieldsByComp = fieldsByComponentFromPlan(plan);
	const checkRouteOwned = hasAnyFieldProp(fieldsByComp) && !hasStatusFieldProp(fieldsByComp);
	const canonicalTitles = canonicalTitlesFromStates(plan.states, options?.canonicalTitle);
	const dataBoundTitles = dataBoundTitleComponents(plan);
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
			dataBoundTitles,
			changes
		);
		return { ...raw, fixtureProps };
	});
	return { plan: { ...plan, states: nextStates }, changes };
}

function hasEmptyArrayProp(fixtureProps: unknown): boolean {
	if (!isPlainObject(fixtureProps)) return false;
	return Object.values(fixtureProps).some(
		(comp) => isPlainObject(comp) && Object.values(comp).some((v) => Array.isArray(v) && v.length === 0)
	);
}

function checkTitleConsistency(
	stateName: string,
	fixtureProps: Record<string, unknown>,
	titleByComponent: Map<string, { title: string; stateName: string }>,
	dataBoundTitles: Set<string>,
	issues: string[]
): void {
	for (const [compPath, compProps] of Object.entries(fixtureProps)) {
		if (!isPlainObject(compProps) || !('title' in compProps)) continue;
		if (/PageHeading\.svelte$/i.test(compPath) && typeof compProps.title !== 'string') {
			issues.push(
				`State "${stateName}" component "${compPath}" prop "title" must be a string (e.g. project.name / part.name), not ${Array.isArray(compProps.title) ? 'array' : typeof compProps.title}`
			);
			continue;
		}
		if (typeof compProps.title !== 'string') continue;
		if (stateName.toLowerCase() === 'empty' && dataBoundTitles.has(compPath)) continue;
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

/** Enforce honest page states: constant titles, route-owned failures notApplicable, no duplicate populated fixtures. */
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
	const dataBoundTitles = dataBoundTitleComponents(plan);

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
		} else if (isPage && isRouteOwnedState && isPlainObject(raw.fixtureProps) && isPlainObject(populatedFixtures) && JSON.stringify(raw.fixtureProps) === JSON.stringify(populatedFixtures)) {
			issues.push(
				`State "${stateName}" reuses the same fixtureProps as "populated"; a failure/loading state must supply distinct status inputs or be marked notApplicable`
			);
		}
		if (
			isPage &&
			stateName.toLowerCase() === 'empty' &&
			hasEmptyArrayProp(raw.fixtureProps) &&
			typeof raw.shows === 'string' &&
			raw.shows.trim().toLowerCase() !== 'empty state' &&
			!EMPTY_SENTENCE_RE.test(raw.shows)
		) {
			issues.push(
				`State "empty" shows ("${raw.shows}") must name a visible empty-state sentence (e.g. "No factories yet"), not only "no cards"`
			);
		}
		if (isPlainObject(raw.fixtureProps)) {
			checkTitleConsistency(stateName, raw.fixtureProps, titleByComponent, dataBoundTitles, issues);
		}
	}
}
