// @harness-uid u_kw7hf3onif
import {
	componentPropTypes,
	typedBindingIssue,
	typedPropIssue,
	type HubRealTypesProjection,
	type TypedBindingLike
} from './uiWiringTypedBind';
import {
	NEEDS_READ_FACTORY,
	NEEDS_READ_PORT,
	NEEDS_READ_STEP,
	NEEDS_SUBMIT_FACTORY,
	NEEDS_SUBMIT_PORT,
	NEEDS_SUBMIT_STEP,
	correctNeedsBindings,
	isNeedsTarget,
	needsCommandIssues,
	type NeedsBindingRow
} from './uiWiringNeedsCommand';

export type TypedPlanRowLike = TypedBindingLike & { factory?: string; step?: string };

/**
 * Plan adjustment for Needs-you and OptionChoice targets: corrected bindings
 * plus the fail-closed issues recorded against the original discovered rows.
 * Null for every other target (existing plan flow unchanged).
 */
export function needsPlanAdjustment(
	target: string,
	rows: readonly NeedsBindingRow[]
): { rows: NeedsBindingRow[]; issues: string[] } | null {
	if (!isNeedsTarget(target)) return null;
	return {
		rows: correctNeedsBindings(target, rows),
		issues: needsCommandIssues(target, rows)
	};
}

function verifiedNeedsTypedIssue(
	catalogue: HubRealTypesProjection,
	row: TypedPlanRowLike
): string | null {
	if (
		row.kind === 'field' &&
		row.factory === NEEDS_READ_FACTORY &&
		row.step === NEEDS_READ_STEP &&
		row.port === NEEDS_READ_PORT
	)
		return typedBindingIssue(catalogue, row);
	if (
		row.kind === 'action' &&
		row.factory === NEEDS_SUBMIT_FACTORY &&
		row.step === NEEDS_SUBMIT_STEP &&
		row.port === NEEDS_SUBMIT_PORT
	)
		return (
			typedBindingIssue(catalogue, { ...row, port: 'option' }) ??
			typedBindingIssue(catalogue, { ...row, port: 'text' })
		);
	return typedBindingIssue(catalogue, row);
}

const TASK_DETAIL_PROPS = new Set([
	'currentWork',
	'latestNote',
	'title',
	'project',
	'agent',
	'startedAt',
	'status'
]);

function isHubTaskDetailReadRow(row: TypedPlanRowLike): boolean {
	return (
		row.component === 'packages/reports/src/built/pages/HubTaskDetailPage.svelte' &&
		row.factory === 'ReadTaskDetail' &&
		row.step === 'read-task-detail' &&
		row.apiRequest === 'GET /api/tasks/:id' &&
		TASK_DETAIL_PROPS.has(row.prop)
	);
}

function isReplacedBuiltPage(target: string | undefined, component: string): boolean {
	if (!target || !component.startsWith('packages/reports/src/built/pages/')) return false;
	const stem = (s: string) =>
		(s.trim().split('/').pop() ?? s.trim())
			.replace(/\.svelte$/, '')
			.replace(/^Hub/, '')
			.replace(/Page$/, '')
			.toLowerCase();
	return stem(target) !== '' && stem(target) === stem(component);
}

/**
 * Typed catalogue and pinned-prop check for one binding row. Verified
 * ReadOpenAsks (port asks -> openAsks) and SubmitAnswer (port choice ->
 * HomeChatInput option/text) prove their real Hub endpoints; for corrected
 * Needs-you rows or the replaced built page itself whose prop is absent from
 * the stale pinned page, only the declared-prop check is skipped. Reused
 * catalog components keep the full prop check.
 */
export function wiringTypedIssue(
	root: string,
	catalogue: HubRealTypesProjection,
	row: TypedPlanRowLike,
	needsTarget: boolean,
	target?: string
): string | null {
	if (
		row.factory === 'ReadSession' &&
		row.port === 'request' &&
		row.apiRequest === 'GET /api/auth/status'
	)
		return typedBindingIssue(catalogue, { ...row, port: 'actor' });
	const issue = verifiedNeedsTypedIssue(catalogue, row);
	if (issue || !(needsTarget || isHubTaskDetailReadRow(row) || isReplacedBuiltPage(target, row.component)))
		return issue ?? typedPropIssue(root, catalogue, row);
	return componentPropTypes(root, row.component)?.has(row.prop)
		? typedPropIssue(root, catalogue, row)
		: null;
}
