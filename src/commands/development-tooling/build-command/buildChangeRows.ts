// @harness-uid u_kw7hf3onif
import type { PlanChangeRow } from './buildChange.types';
import type { PlanPart, PublishedPlan } from './buildTask.types';

/** What a row says about its part, without the fields it leaves empty. */
function said(row: PlanChangeRow): Partial<PlanPart> {
	const fields: { [Field in keyof PlanPart]?: PlanPart[Field] | null } = {
		decision: row.action,
		unit: row.unit,
		source: row.source,
		contract: row.contract,
		reason: row.reason,
		// A row without tests leaves them to the build's own lookup.
		tests: row.tests?.length ? row.tests : undefined,
		users: row.users,
		compatible: row.compatibility?.statement,
		variantOf: row.variantOf,
		variant: row.variant
	};
	const kept = Object.entries(fields).filter(([, value]) => value != null && value !== '');
	return Object.fromEntries(kept);
}

/** A part with the decision its row gives it; what the row leaves empty stays as the part has it. */
const withRow = (part: PlanPart, row: PlanChangeRow | undefined): PlanPart =>
	row ? { ...part, ...said(row) } : part;

/**
 * Pure: a saved change plan with each row's decision on the part it names. `harness plan page`
 * keeps the decisions in one block of rows; the build reads them part by part. A row that names
 * no part (a unit the new design no longer shows) gives no task. Other plans are returned as is.
 */
export function rowsOnParts(plan: PublishedPlan): PublishedPlan {
	const rows = new Map((plan.change?.rows ?? []).map((row) => [row.part, row]));
	if (!rows.size) return plan;
	const fold = (parts: PlanPart[]) => parts.map((part) => withRow(part, rows.get(part.name)));
	return { ...plan, main: fold(plan.main), shared: fold(plan.shared) };
}
