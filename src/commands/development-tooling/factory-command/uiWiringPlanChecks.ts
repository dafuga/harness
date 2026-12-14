import type { z } from 'zod';
import type { inventoryItems } from './uiWiringInventory';
import type { PlanRow } from './uiWiringPlanPorts';
import { type proposal, uiStates } from './uiWiringPlanSchema';

function unique(keys: string[], issues: string[]) {
	const seen = new Set<string>();
	for (const key of keys) {
		if (seen.has(key)) issues.push('Duplicate ' + key);
		seen.add(key);
	}
}

const FILTER_OR_TAB_SELECTOR_RE =
	/\b(?:filter|tab)\b|data-filter|role=["']tab["']|#pg-(?:all|reads|writes|pending|history|tracker|claude|change-history|apps)/i;
const FILTER_OR_TAB_LABEL_RE =
	/^(?:all(?:\s+\w+)?|reads|writes|pending|history|tracker|claude|change history)$/i;
const ROW_PARAM_ROUTE_RE = /:(?:partid|itemid|taskid)\b/i;
const ROW_CONTROL_SELECTOR_RE = /\b(?:li|tr|article|tile|card|row|grid)\b|(?:open|view)-?task/i;

function isInvalidRowRouteBinding(b: Pick<PlanRow, 'selector' | 'label'>, route: string): boolean {
	const isFilterOrTab = FILTER_OR_TAB_SELECTOR_RE.test(b.selector) || FILTER_OR_TAB_LABEL_RE.test(b.label.trim());
	const isRowControl = !isFilterOrTab && ROW_CONTROL_SELECTOR_RE.test(b.selector);
	const isRowRoute = ROW_PARAM_ROUTE_RE.test(route) || /^\/tasks\/:id$/i.test(route);
	return isRowRoute && (!isRowControl || isFilterOrTab);
}

/** Reject parameterized row routes bound to non-row controls such as filters or tabs. */
export function rowRouteIssues(
	bindings: readonly Pick<PlanRow, 'kind' | 'selector' | 'label' | 'step' | 'route'>[]
): string[] {
	const issues: string[] = [];
	for (const b of bindings) {
		if (b.kind !== 'route') continue;
		const route = b.route ?? b.step;
		if (!/:[A-Za-z]\w*/.test(route)) continue;
		if (isInvalidRowRouteBinding(b, route)) {
			issues.push(
				`Route ${route} has a row parameter and cannot bind to non-row control ${b.selector} (${b.label}); use ui-local for filters and tabs`
			);
		}
	}
	return issues;
}

const UI_LOCAL_DATA_PROP_RE =
	/^(?:cards|plans|tasks|agents|agent|projects|project|requests|runs|scheduled|reminders|asks|items|screenshots|part|detail|apps)$/i;

const PAGE_OWN_ROUTE: Record<string, string> = {
	home: '/home',
	tasks: '/tasks',
	plans: '/plans',
	projects: '/projects',
	agents: '/agents',
	scheduled: '/scheduled',
	vault: '/vault',
	reminders: '/reminders',
	settings: '/settings',
	projectdetail: '/projects/:id',
	taskdetail: '/tasks/:id'
};

/** Reject route bindings that link a page to itself (e.g. Open steps -> /plans on HubPlansPage). */
export function selfRouteIssues(
	target: string,
	bindings: readonly Pick<PlanRow, 'kind' | 'selector' | 'label' | 'step' | 'route'>[]
): string[] {
	const key = target.trim().replace(/^Hub/, '').replace(/Page$/, '').toLowerCase();
	const own = PAGE_OWN_ROUTE[key];
	if (!own) return [];
	const issues: string[] = [];
	for (const b of bindings) {
		if (b.kind !== 'route') continue;
		const route = (b.route ?? b.step).trim().toLowerCase().replace(/\/+$/, '') || '/';
		if (route === own && !/\.ex-tab-active\b/i.test(b.selector)) {
			issues.push(
				`Route ${b.route ?? b.step} links ${target} to itself (${b.selector}); remove self-links or use ui-local state`
			);
		}
	}
	return issues;
}

/** Reject ui-local bindings on user-data collections or records; headings, titles, filters and tabs remain allowed. */
export function uiLocalDataIssues(
	bindings: readonly Pick<PlanRow, 'kind' | 'component' | 'prop' | 'factory'>[]
): string[] {
	const issues: string[] = [];
	for (const b of bindings) {
		if (b.kind === 'field' && b.factory === 'ui-local' && UI_LOCAL_DATA_PROP_RE.test(b.prop)) {
			issues.push(
				`Field ${b.component}.${b.prop} binds user data to ui-local; bind it to a real operation's typed result instead`
			);
		}
	}
	return issues;
}

function isFieldItemCovered(item: ReturnType<typeof inventoryItems>[number], bindings: z.infer<typeof proposal>['bindings']): boolean {
	const sel = item.selector.trim();
	if (/(?:#ny-title|\bh1\b)/i.test(sel) && bindings.some((b) => b.kind === 'field' && b.component.endsWith('/PageHeading.svelte') && b.prop === 'title')) {
		return true;
	}
	return /(?:^|[\s>+~])(?:textarea|input|select)(?:[.#:\[\s]|$)/i.test(sel) &&
		bindings.some((b) => b.kind === 'action' && b.selector === item.selector && b.factory === 'ui-local');
}

function isActionOrRouteCovered(item: ReturnType<typeof inventoryItems>[number], bindings: z.infer<typeof proposal>['bindings']): boolean {
	const sel = item.selector.trim();
	if (item.kind === 'action' && /(?:^|[\s>+~])a\.(?:active|ex-tab-active|ex-crumb-current)\b/i.test(sel)) return true;
	if (/ex-crumb[^>]*a:nth-of-type\(5\)/i.test(sel)) return true;
	return item.kind === 'action' &&
		/(?:^|[\s>+~])(?:a|article\.tile)(?:[.#:\[\s]|$)/i.test(sel) &&
		bindings.some((b) => b.kind === 'route' && b.selector === item.selector);
}

function isInventoryItemCovered(item: ReturnType<typeof inventoryItems>[number], bindings: z.infer<typeof proposal>['bindings']): boolean {
	if (bindings.some((b) => b.kind === item.kind && b.selector === item.selector)) return true;
	if (item.kind === 'field') return isFieldItemCovered(item, bindings);
	return isActionOrRouteCovered(item, bindings);
}

export function coverage(items: ReturnType<typeof inventoryItems>, data: z.infer<typeof proposal>, issues: string[]) {
	unique(data.bindings.map((b) => b.component + ' ' + b.prop), issues);
	unique(data.bindings.map((b) => b.kind + ' ' + b.selector), issues);
	unique(data.states.map((s) => s.name), issues);
	for (const item of items) {
		if (!isInventoryItemCovered(item, data.bindings)) {
			issues.push('Unmapped ' + item.kind + ' ' + item.selector + ' (' + item.label + ')');
		}
	}
	for (const name of uiStates) {
		if (!data.states.some((s) => s.name === name)) issues.push('Describe or exclude ' + name);
	}
	if (!data.states.some((s) => s.name === 'populated' && 'shows' in s)) {
		issues.push('Missing populated state');
	}
}
