// @harness-uid u_kw7hf3onif
import type { z } from 'zod';
import { isDestructiveStepMatch } from './uiWiringGuard';
import type { proposal } from './uiWiringPlan';
import { resolveOwner } from './uiWiringRegistry';
import { typedBindingIssue, typedPropIssue } from './uiWiringTypedBind';
import type { typedCatalogue } from './uiWiringTypedBind';

function isDestructiveMismatch(row: {
	kind: string;
	factory: string;
	label: string;
	selector: string;
	prop: string;
	step: string;
	port: string;
}): boolean {
	return (
		row.kind !== 'field' &&
		row.factory !== 'route' &&
		isDestructiveStepMatch(`${row.label} ${row.selector} ${row.prop}`, `${row.step} ${row.port}`)
	);
}
function blockedByCatalogueError(
	typed: ReturnType<typeof typedCatalogue>,
	row: { kind: string; apiRequest?: string }
): boolean {
	return (
		!!typed &&
		'error' in typed &&
		(row.kind !== 'route' || (!!row.apiRequest && row.apiRequest !== 'local only'))
	);
}
function unverifiedIssue(row: {
	kind: string;
	label: string;
	factory: string;
	step: string;
	port: string;
}): string {
	return (
		'Unverified ' +
		row.kind +
		' ' +
		row.label +
		' → ' +
		row.factory +
		' / ' +
		row.step +
		' / ' +
		row.port
	);
}
export function planBindingRow(
	root: string,
	typed: ReturnType<typeof typedCatalogue>,
	row: z.infer<typeof proposal>['bindings'][number],
	issues: string[]
) {
	if (isDestructiveMismatch(row)) {
		issues.push(
			`Destructive step ${row.factory}.${row.step} cannot bind to non-destructive element ${row.label}`
		);
		return [];
	}
	if (blockedByCatalogueError(typed, row)) return [];
	try {
		const resolved = [{ ...row, ...resolveOwner(root, row) }];
		if (!typed || 'error' in typed) return resolved;
		const issue =
			typedBindingIssue(typed.catalogue, row) ?? typedPropIssue(root, typed.catalogue, row);
		if (issue) {
			issues.push(issue);
			return [];
		}
		return resolved;
	} catch {
		issues.push(unverifiedIssue(row));
		return [];
	}
}
