// @harness-uid u_kw7hf3onif
// Hub list-page collection contract. Artboard samples must never become
// per-row scalar props (taskId, taskId2, ...): every list page binds ONE
// typed collection from a real factory step with a typed-catalogue-proved
// request, renders a keyed each of ALL rows, and keeps filters, counts and
// forms out of the cards. Needs-you pages are owned by uiWiringNeedsCommand.
import { collectionProps, collectionSpecFor, collectionStem } from './uiWiringCollectionSpecs';
import type {
	CollectionBindingRow,
	CollectionInventoryItem,
	CollectionSpec
} from './uiWiringCollections.types';

export { collectionsStates } from './uiWiringCollectionsStates';
export {
	collectionPageKind,
	collectionProps,
	collectionSpecFor,
	collectionSpecs,
	collectionStem,
	isCollectionProp,
	isNeedsListTargetName
} from './uiWiringCollectionSpecs';
export type {
	CollectionActionSpec,
	CollectionBindingRow,
	CollectionCountSpec,
	CollectionFilterSpec,
	CollectionInventoryItem,
	CollectionSpec
} from './uiWiringCollections.types';

const local = 'local only';

function specFor(
	target: string,
	rows: readonly CollectionBindingRow[]
): CollectionSpec | undefined {
	// A plan with rows fires only when a row actually binds the page
	// component; catalog-only or foreign-component plans pass through.
	if (rows.some(sampleCount)) return collectionSpecFor(target);
	if (rows.length) return rows.map((r) => collectionSpecFor(r.component)).find(Boolean);
	return collectionSpecFor(target);
}

const kindOrder = { route: 0, field: 1, action: 2 } as const;
function sorted(rows: readonly CollectionBindingRow[]): CollectionBindingRow[] {
	return [...rows].sort(
		(a, b) =>
			kindOrder[a.kind] - kindOrder[b.kind] ||
			a.prop.localeCompare(b.prop) ||
			a.selector.localeCompare(b.selector)
	);
}

function specRows(spec: CollectionSpec, component: string): CollectionBindingRow[] {
	const rows: CollectionBindingRow[] = [
		{
			kind: 'field',
			selector: spec.selector,
			label: spec.label,
			component,
			prop: spec.prop,
			factory: spec.factory,
			step: spec.step,
			port: spec.port,
			apiRequest: spec.apiRequest
		}
	];
	if (spec.count)
		rows.push({
			kind: 'field',
			selector: 'span.collection-count',
			label: 'Count',
			component,
			prop: spec.count.prop,
			factory: spec.count.factory,
			step: spec.count.step,
			port: spec.count.port,
			apiRequest: local
		});
	for (const filter of spec.filters ?? [])
		rows.push({
			kind: 'action',
			selector:
				spec.factory === 'ReadScheduled' || spec.factory === 'ReadRequests'
					? `button#pg-${filter.prop}`
					: filter.prop === 'changeHistory'
						? 'button#pg-change-history'
						: `button[data-filter="${filter.prop}"]`,
			label: filter.label,
			component,
			prop: filter.prop,
			factory: filter.factory,
			step: filter.step,
			port: filter.port,
			apiRequest: filter.factory === spec.factory ? spec.apiRequest : local
		});
	for (const ctrl of spec.localControls ?? [])
		rows.push({
			kind: ctrl.kind ?? 'action',
			selector: ctrl.selector,
			label: ctrl.label,
			component,
			prop: ctrl.prop,
			factory: 'ui-local',
			step: ctrl.step,
			port: ctrl.port,
			apiRequest: local
		});
	if (spec.rowAction)
		rows.push({
			kind: 'action',
			selector:
				spec.rowAction.prop === 'openChat'
					? 'button#pg-open-chat'
					: spec.rowAction.prop === 'toggleSteps'
						? 'button#pg-open-steps'
						: spec.rowAction.prop === 'openApp'
							? 'button#pg-open'
							: spec.factory === 'ReadRequests'
								? `button#pg-${spec.rowAction.prop}`
								: `button[data-action="${spec.rowAction.prop}"]`,
			label:
				spec.rowAction.prop === 'openChat'
					? 'Open chat'
					: spec.rowAction.prop === 'toggleSteps'
						? 'Open steps'
						: spec.rowAction.prop === 'openApp'
							? 'Open'
							: spec.factory === 'ReadRequests'
								? spec.rowAction.prop.charAt(0).toUpperCase() + spec.rowAction.prop.slice(1)
								: spec.rowAction.prop,
			component: spec.rowAction.component ?? component,
			prop: spec.rowAction.prop,
			factory: spec.rowAction.factory,
			step: spec.rowAction.step,
			port: spec.rowAction.port,
			apiRequest: spec.rowAction.apiRequest
		});
	if (spec.rowRoute)
		rows.push({
			kind: 'route',
			selector: spec.rowRoute.selector,
			label: spec.rowRoute.label,
			component: spec.rowRoute.component,
			prop: spec.rowRoute.prop,
			factory: 'route',
			step: spec.rowRoute.route,
			port: 'navigate',
			route: spec.rowRoute.route,
			apiRequest: local
		});
	return rows;
}

function sampleCount(row: CollectionBindingRow) {
	return (
		row.kind === 'field' &&
		(/^count[0-9]+$/i.test(row.prop) || /^load-count[0-9]+$/i.test(row.step))
	);
}
function dropped(spec: CollectionSpec, row: CollectionBindingRow): boolean {
	if (sampleCount(row)) return true;
	if (spec.name === 'HubProjectDetailPage' && row.selector === 'main .ny-head .hx-pill') return true;
	if (collectionStem(row.component) !== collectionStem(spec.name)) return false;
	if (spec.mode === 'replace') return row.kind !== 'route';
	return (spec.drop ?? []).some((re) => re.test(row.prop));
}

/**
 * Collapse per-sample rows into the typed collection. Replace mode keeps only
 * routes (and other components' rows); merge mode drops only sample-numbered
 * families. Corrected rows win over kept rows with the same kind+prop.
 */
export function correctCollectionBindings(
	target: string,
	rows: readonly CollectionBindingRow[]
): CollectionBindingRow[] {
	const spec = specFor(target, rows);
	if (!spec) return [...rows];
	const component =
		rows.find((r) => collectionStem(r.component) === collectionStem(spec.name))?.component ??
		spec.component;
	const additions = specRows(spec, component);
	const keys = new Set(additions.map((r) => `${r.kind} ${r.prop} ${r.component}`));
	const kept = rows.filter(
		(r) => !dropped(spec, r) && !keys.has(`${r.kind} ${r.prop} ${r.component}`)
	);
	return sorted([...kept, ...additions]);
}

export function collectionsInventory(
	rows: readonly CollectionBindingRow[]
): CollectionInventoryItem[] {
	return rows.map(({ kind, selector, label }) => ({ kind, selector, label }));
}

/** Inventory matching the corrected bindings, so plan coverage stays honest. */
export function correctCollectionInventory(
	target: string,
	rows: readonly CollectionBindingRow[],
	items: readonly CollectionInventoryItem[]
): CollectionInventoryItem[] {
	const spec = specFor(target, rows);
	if (!spec) return [...items];
	const corrected = correctCollectionBindings(target, rows);
	const correctedKeys = new Set(corrected.map((r) => `${r.kind} ${r.selector}`));
	const listBound = corrected.some(row => row.prop === spec.prop && row.factory === spec.factory && row.step === spec.step);
	const kept = items.filter(
		(item) =>
			!(spec.name === 'HubProjectDetailPage' && /^button#pg-(?:open-project|apps-\d+|open(?:-\d+)?)$/i.test(item.selector)) &&
			!(listBound && item.kind === 'field' && (
				item.selector === 'main .ny-grid > li' ||
				(item.selector === 'main .ny-head .hx-pill' && /^Count\s+\d+(?:\s+\w+)?$/i.test(item.label))
			)) &&
			!rows.some(
				(r) =>
					r.kind === item.kind &&
					r.selector === item.selector &&
					!correctedKeys.has(`${r.kind} ${r.selector}`)
			)
	);
	const present = new Set(kept.map((i) => `${i.kind} ${i.selector} ${i.label}`));
	const additions = collectionsInventory(
		corrected.filter(
			(r) =>
				collectionStem(r.component) === collectionStem(spec.name) ||
				(spec.rowAction?.component !== undefined && r.component === spec.rowAction.component) ||
				(spec.rowRoute?.component !== undefined && r.component === spec.rowRoute.component)
		)
	).filter((i) => !present.has(`${i.kind} ${i.selector} ${i.label}`));
	return [...kept, ...additions];
}

/** Sample-numbered prop: trailing digits (taskId2) or digit+capital (project1Name). */
export function isSampleNumberedProp(prop: string): boolean {
	return /\d+[A-Z]/.test(prop) || /[A-Za-z]\d+$/.test(prop);
}

type OwnRows = readonly CollectionBindingRow[];

function sampleIssues(spec: CollectionSpec, own: OwnRows): string[] {
	const owned = new Set(collectionProps(spec.name));
	return own
		.filter((r) => !owned.has(r.prop) && isSampleNumberedProp(r.prop))
		.map(
			(r) =>
				`List page ${spec.name} binds sample-numbered prop ${r.prop}; bind the ${spec.prop} collection instead (one prop for every row)`
		);
}

function collectionFieldIssues(spec: CollectionSpec, own: OwnRows): string[] {
	const found = own.find((r) => r.kind === 'field' && r.prop === spec.prop);
	if (!found)
		return [
			`List page ${spec.name} is missing the ${spec.prop} collection field from ${spec.factory}.${spec.step}`
		];
	if (found.apiRequest !== spec.apiRequest)
		return [
			`List page ${spec.name} collection ${spec.prop} apiRequest must be ${spec.apiRequest}; found ${found.apiRequest ?? '(none)'}`
		];
	return [];
}

function countIssues(spec: CollectionSpec, own: OwnRows): string[] {
	if (!spec.count) return [];
	const found = own.find((r) => r.kind === 'field' && r.prop === spec.count!.prop);
	if (!found)
		return [
			`List page ${spec.name} is missing the bound count field ${spec.count.prop} from ${spec.count.factory}.${spec.count.step}`
		];
	if (found.port !== spec.count.port || found.step !== spec.count.step)
		return [
			`List page ${spec.name} count must come from ${spec.count.factory}.${spec.count.step} port ${spec.count.port}; found ${found.step} port ${found.port}`
		];
	return [];
}

function filterAndActionIssues(spec: CollectionSpec, own: OwnRows, all: OwnRows): string[] {
	const issues = (spec.filters ?? [])
		.filter((f) => !own.some((r) => r.kind === 'action' && r.prop === f.prop))
		.map(
			(f) =>
				`List page ${spec.name} is missing filter action ${f.prop} from ${f.factory}.${f.step} (filters sit above the list)`
		);
	const actionRows = spec.rowAction?.component ? all : own;
	if (spec.rowAction && !actionRows.some((r) => r.kind === 'action' && r.prop === spec.rowAction!.prop))
		issues.push(
			`List page ${spec.name} is missing the single row action ${spec.rowAction.prop}; per-row numbered actions are refused`
		);
	return issues;
}

/** Fail-closed contract check for list pages (empty = compliant). */
export function collectionsCommandIssues(
	target: string,
	rows: readonly CollectionBindingRow[]
): string[] {
	const spec = specFor(target, rows);
	if (!spec) return [];
	const own = rows.filter((r) => collectionStem(r.component) === collectionStem(spec.name));
	return [
		...sampleIssues(spec, own),
		...collectionFieldIssues(spec, own),
		...countIssues(spec, own),
		...filterAndActionIssues(spec, own, rows)
	];
}

export { collectionsPromptText } from './uiWiringCollectionsPrompt';
