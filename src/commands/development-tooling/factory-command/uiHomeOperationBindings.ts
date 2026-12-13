// @harness-uid u_kw7hf3onif
import type { PlanRow } from './uiWiringPlanPorts';

export interface HomeInventoryItem {
	kind: 'action' | 'field' | 'route';
	selector: string;
	label: string;
}

interface HomeFieldSpec {
	selector: string;
	label: string;
	prop: string;
	factory: string;
	step: string;
	port: string;
	apiRequest: string;
}

const DEFAULT_HOME_COMPONENT = 'packages/reports/src/built/pages/HubHomePage.svelte';
const LEGACY_QUIET_SELECTOR = 'main p.ny-quiet-line';
const LEGACY_HOME_FACTORY = 'HubHomePageFactory';

export const HOME_COUNT_SPECS: readonly HomeFieldSpec[] = [
	{
		selector: 'main .ny-grid > li:nth-of-type(1) .ny-q',
		label: 'Needs you',
		prop: 'needsYouCount',
		factory: 'ReadOpenAsks',
		step: 'read-open-asks',
		port: 'asks',
		apiRequest: 'GET /api/needs-you'
	},
	{
		selector: 'main .ny-grid > li:nth-of-type(2) .ny-q',
		label: 'Blocked',
		prop: 'blockedCount',
		factory: 'ReadTasks',
		step: 'read-tasks',
		port: 'tasks',
		apiRequest: 'GET /api/tasks'
	},
	{
		selector: 'main .ny-grid > li:nth-of-type(3) .ny-q',
		label: 'In progress',
		prop: 'inProgressCount',
		factory: 'ReadTasks',
		step: 'read-tasks',
		port: 'tasks',
		apiRequest: 'GET /api/tasks'
	},
	{
		selector: 'main .ny-grid > li:nth-of-type(4) .ny-q',
		label: 'Agents',
		prop: 'agentsCount',
		factory: 'ReadAgents',
		step: 'read-agents',
		port: 'agents',
		apiRequest: 'GET /api/agents'
	}
];

export const HOME_QUIET_STATUS_SPECS: readonly HomeFieldSpec[] = [
	{
		selector: 'main p.ny-quiet-line [data-status="overview"]',
		label: 'Overview status',
		prop: 'overviewStatus',
		factory: 'ReadOverviewStatus',
		step: 'read-overview-status',
		port: 'status',
		apiRequest: 'GET /api/status/overview'
	},
	{
		selector: 'main p.ny-quiet-line [data-status="quota"]',
		label: 'Quota status',
		prop: 'quota',
		factory: 'ReadQuota',
		step: 'read-quota',
		port: 'quota',
		apiRequest: 'GET /api/status/quota'
	},
	{
		selector: 'main p.ny-quiet-line [data-status="computers"]',
		label: 'Linked computers',
		prop: 'computers',
		factory: 'ReadComputers',
		step: 'read-computers',
		port: 'computers',
		apiRequest: 'GET /api/remote/hosts'
	}
];

const HOME_FIELD_SPECS: readonly HomeFieldSpec[] = [
	...HOME_COUNT_SPECS,
	...HOME_QUIET_STATUS_SPECS
];
const MANAGED_SELECTORS = new Set<string>([
	LEGACY_QUIET_SELECTOR,
	...HOME_FIELD_SPECS.map((spec) => spec.selector)
]);
const MANAGED_PROPS = new Set<string>([
	'needsYou4',
	'blocked1',
	'inProgress2',
	'agents4',
	...HOME_FIELD_SPECS.map((spec) => spec.prop)
]);

function targetStem(name: string): string {
	return (name.trim().split('/').pop() ?? name.trim()).replace(/\.svelte$/, '').toLowerCase();
}

export function isHomeOperationTarget(target: string): boolean {
	return /^(?:hub)?home(?:page)?$/.test(targetStem(target));
}

function isHomePageComponent(component: string): boolean {
	return /^(?:hub)?home(?:page)?$/.test(targetStem(component));
}

function resolveHomeComponent(rows: readonly PlanRow[]): string {
	const existing = rows.find((row) => isHomePageComponent(row.component));
	return existing?.component ?? DEFAULT_HOME_COMPONENT;
}

function isReplacedHomeField(row: PlanRow): boolean {
	if (row.kind !== 'field' || !isHomePageComponent(row.component)) return false;
	return (
		row.factory === LEGACY_HOME_FACTORY ||
		MANAGED_SELECTORS.has(row.selector) ||
		MANAGED_PROPS.has(row.prop)
	);
}

function buildCanonicalRows(component: string): PlanRow[] {
	return HOME_FIELD_SPECS.map((spec) => ({
		kind: 'field',
		selector: spec.selector,
		label: spec.label,
		component,
		prop: spec.prop,
		factory: spec.factory,
		step: spec.step,
		port: spec.port,
		apiRequest: spec.apiRequest
	}));
}

/**
 * Reconcile HubHomePage / Home field bindings to dedicated operation reads
 * (four counts + three quiet-status reads), preserving routes, catalog
 * components, unknown actions and unrelated fields without HubHomePageFactory.
 */
export function homeBindings(target: string, rows: readonly PlanRow[]): PlanRow[] {
	if (!isHomeOperationTarget(target)) return [...rows];
	const component = resolveHomeComponent(rows);
	const kept = rows.filter((row) => !isReplacedHomeField(row));
	return [...kept, ...buildCanonicalRows(component)];
}

/**
 * Reconcile Home inventory against canonical count and quiet-status fields
 * (even when input rows omit them), without losing routes, unknown actions
 * or unrelated fields.
 */
export function homeInventory<T extends HomeInventoryItem>(
	target: string,
	items: readonly T[],
	rows: readonly PlanRow[]
): HomeInventoryItem[] {
	if (!isHomeOperationTarget(target)) return [...items];
	const effective = homeBindings(target, rows);
	const effectiveKeys = new Set(effective.map((row) => `${row.kind} ${row.selector}`));
	const droppedRowKeys = new Set(
		rows
			.filter((row) => isReplacedHomeField(row) && !effectiveKeys.has(`${row.kind} ${row.selector}`))
			.map((row) => `${row.kind} ${row.selector}`)
	);
	const kept: HomeInventoryItem[] = items.filter((item) => {
		if (item.kind === 'field' && item.selector === LEGACY_QUIET_SELECTOR) return false;
		return !droppedRowKeys.has(`${item.kind} ${item.selector}`);
	});
	const present = new Set(kept.map((item) => `${item.kind} ${item.selector}`));
	const additions: HomeInventoryItem[] = HOME_FIELD_SPECS.filter(
		(spec) => !present.has(`field ${spec.selector}`)
	).map((spec) => ({ kind: 'field', selector: spec.selector, label: spec.label }));
	return [...kept, ...additions];
}
