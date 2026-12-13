// @harness-uid u_kw7hf3onif
import {
	componentPropTypes,
	typedBindingIssue,
	typedPropIssue,
	type HubRealTypesProjection,
	type TypedBindingLike
} from './uiWiringTypedBind';
import {
	correctNeedsBindings,
	isNeedsAnswerTarget,
	isNeedsListTarget,
	needsCommandIssues,
	type NeedsBindingRow
} from './uiWiringNeedsCommand';

/**
 * Plan adjustment for Needs-you targets: corrected bindings plus the
 * fail-closed issues recorded against the original discovered rows.
 * Null for every other target (existing plan flow unchanged).
 */
export function needsPlanAdjustment(
	target: string,
	rows: readonly NeedsBindingRow[]
): { rows: NeedsBindingRow[]; issues: string[] } | null {
	if (!isNeedsAnswerTarget(target) && !isNeedsListTarget(target)) return null;
	return {
		rows: correctNeedsBindings(target, rows),
		issues: needsCommandIssues(target, rows)
	};
}

/**
 * Typed catalogue and pinned-prop check for one binding row. For corrected
 * Needs-you rows whose prop is absent from the stale pinned page, only the
 * declared-prop check is skipped (the rebuild candidate proves the new
 * props at build time); endpoint and field proof still applies.
 */
export function wiringTypedIssue(
	root: string,
	catalogue: HubRealTypesProjection,
	row: TypedBindingLike,
	needsTarget: boolean
): string | null {
	const issue = typedBindingIssue(catalogue, row);
	if (issue || !needsTarget) return issue ?? typedPropIssue(root, catalogue, row);
	return componentPropTypes(root, row.component)?.has(row.prop)
		? typedPropIssue(root, catalogue, row)
		: null;
}
