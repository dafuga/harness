// @harness-uid u_kw7hf3onif
import { correctDomainBindings, domainCommandIssues } from './domainRegistry';
import type { DomainBindingRow } from './domainRegistry.types';
import { collectionSpecFor } from './uiWiringCollectionSpecs';
import { resolveOwner } from './uiWiringRegistry';
import { typedBindingIssue, type HubRealTypesProjection } from './uiWiringTypedBind';

export interface ResolvedDomainBinding<T extends DomainBindingRow> {
	row: T;
	owner: ReturnType<typeof resolveOwner>;
	fallbackPreserved: boolean;
}

function preservesLiveEndpoint(original: DomainBindingRow, candidate: DomainBindingRow): boolean {
	if (!original.apiRequest || original.apiRequest === 'local only') return true;
	return candidate.apiRequest !== 'local only';
}

function canUseCanonical(
	root: string,
	original: DomainBindingRow,
	candidate: DomainBindingRow,
	catalogue: HubRealTypesProjection | null
): ReturnType<typeof resolveOwner> | null {
	if (candidate === original) return null;
	if (!preservesLiveEndpoint(original, candidate)) return null;
	if (catalogue && typedBindingIssue(catalogue, candidate) !== null) return null;
	try {
		return resolveOwner(root, candidate);
	} catch {
		return null;
	}
}

/**
 * Rewrite a binding row to its canonical domain step only when its API,
 * step and contract match on `root`, preserving live endpoints otherwise.
 */
export function resolveDomainBinding<T extends DomainBindingRow>(
	root: string,
	target: string,
	row: T,
	catalogue: HubRealTypesProjection | null
): ResolvedDomainBinding<T> {
	const task = taskOperationRow(target, row);
	if (task) {
		const owner = resolveOwner(root, task);
		return { row: task, owner, fallbackPreserved: false };
	}
	const candidate = correctDomainBindings(target, [row])[0] ?? row;
	const canonicalOwner = canUseCanonical(root, row, candidate, catalogue);
	if (canonicalOwner) return { row: candidate, owner: canonicalOwner, fallbackPreserved: false };
	return {
		row,
		owner: resolveOwner(root, row),
		fallbackPreserved: candidate !== row
	};
}

function taskFieldProp(selector: string, port: string) {
	if (port === 'latestNote') return port;
	if (selector.includes('ny-project-identity')) return 'project';
	if (selector.includes('ny-task-start')) return 'startedAt';
	if (selector.includes('ny-task-facts')) return 'agent';
	if (selector.includes('ny-title')) return 'title';
	if (selector.includes('ny-status')) return 'status';
	if (selector.includes('ny-current-work')) return 'currentWork';
	return port;
}
function taskDetailFieldRow<T extends DomainBindingRow>(row: T): T {
	const port = /latestNote|latest[-_ ]note/i.test([row.port, row.prop, row.selector].join(' '))
		? 'latestNote'
		: 'task';
	return {
		...row,
		factory: 'ReadTaskDetail',
		step: 'read-task-detail',
		port,
		prop:
			port === 'latestNote' || row.selector.includes('.ny-') || row.selector.startsWith('#')
				? taskFieldProp(row.selector, port)
				: row.prop,
		apiRequest: 'GET /api/tasks/:id'
	};
}

function isTaskDetailCatalogComponent(component: string): boolean {
	return /\/(?:PageHeading|SectionHeading|CardFrame)\.svelte$/.test(component);
}

function taskDetailRow<T extends DomainBindingRow>(row: T): T | undefined {
	if (isTaskDetailCatalogComponent(row.component)) return undefined;
	if (row.kind === 'action' && row.step === 'close-detail')
		return {
			...row,
			kind: 'route',
			factory: 'route',
			step: '/tasks',
			route: '/tasks',
			apiRequest: 'local only'
		};
	if (row.kind === 'field') return taskDetailFieldRow(row);
	const action = [row.selector, row.step, row.prop, row.label].join(' ');
	if (/chat/i.test(action))
		return {
			...row,
			factory: 'OpenTaskChat',
			step: 'open-task-chat',
			port: 'message',
			prop: 'openChat',
			apiRequest: 'POST /api/tasks/:id/chat'
		};
	if (/control/i.test(action))
		return {
			...row,
			factory: 'ControlTask',
			step: 'control-task',
			port: 'action',
			prop: 'controlTask',
			apiRequest: 'POST /api/tasks/:id/control'
		};
	return undefined;
}

function taskOperationRow<T extends DomainBindingRow>(target: string, row: T): T | undefined {
	if (row.kind === 'route') return undefined;
	const list = /^(Hub)?Tasks(Page)?$/.test(target);
	const detail = /^(Hub)?TaskDetail(Page)?$/.test(target);
	if (list && row.kind === 'field' && ['tasks', 'taskList'].includes(row.prop))
		return {
			...row,
			factory: 'ReadTasks',
			step: 'read-tasks',
			prop: 'tasks',
			port: 'tasks',
			apiRequest: 'GET /api/tasks'
		};
	return detail ? taskDetailRow(row) : undefined;
}

function specOwnedKeys(target: string): Set<string> {
	const spec = collectionSpecFor(target);
	if (!spec) return new Set();
	const keys = [`${spec.factory}/${spec.step}`];
	if (spec.count) keys.push(`${spec.count.factory}/${spec.count.step}`);
	for (const filter of spec.filters ?? []) keys.push(`${filter.factory}/${filter.step}`);
	if (spec.rowAction) keys.push(`${spec.rowAction.factory}/${spec.rowAction.step}`);
	return new Set(keys);
}

/**
 * Collect fail-closed domain issues for unmapped/sample steps while skipping
 * collection-spec-owned rows and intentionally preserved live fallbacks.
 */
export function collectDomainIssues(
	target: string,
	rows: readonly DomainBindingRow[],
	fallbackKeys: ReadonlySet<string>
): string[] {
	const owned = specOwnedKeys(target);
	const checked = rows.filter((r) => {
		const key = `${r.factory}/${r.step}`;
		return !owned.has(key) && !fallbackKeys.has(key);
	});
	return domainCommandIssues(target, checked);
}
