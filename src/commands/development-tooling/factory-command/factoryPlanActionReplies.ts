// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../core/errors';
import type { FactoryJudgeRow, FactoryPlannedPart } from './factoryPlan.types';

const DATA_ACTION_PREFIX = 'permission:d1:';

/** Outside data actions (e.g. `d1:read`, `d1:write`) declared on a planned part. */
export function dataActionsForPart(part: FactoryPlannedPart): string[] {
	return [
		...new Set(
			part.designRowsCovered
				.filter((row) => row.startsWith(DATA_ACTION_PREFIX))
				.map((row) => row.slice('permission:'.length))
		)
	];
}

function isNonFailureRow(row: FactoryJudgeRow): boolean {
	return row.lane !== 'failure' && row.scenario !== 'failure';
}

/** Derive default scripted replies for data actions from the part's declared outputs. */
export function deriveRowActionReplies(
	part: FactoryPlannedPart,
	row: FactoryJudgeRow
): Record<string, Record<string, unknown>> | undefined {
	if (!isNonFailureRow(row) || part.contract.outputs.length === 0) return undefined;
	const actions = dataActionsForPart(part);
	if (actions.length === 0) return undefined;
	const template = Object.fromEntries(part.contract.outputs.map((key) => [key, `${key}-sample`]));
	return Object.fromEntries(actions.map((action) => [action, { ...template }]));
}

/** Prompt guidance requiring exact data-action reply keys matching declared outputs. */
export function dataActionReplyGuidance(part: FactoryPlannedPart): string[] {
	const actions = dataActionsForPart(part);
	if (actions.length === 0 || part.contract.outputs.length === 0) return [];
	return [
		`For data actions (${actions.join(', ')}), every non-failure testRow MUST include actionReplies with exact top-level keys ${JSON.stringify(part.contract.outputs)} matching the declared outputs.`
	];
}

/** Refuse missing or mismatched keys in scripted data-action replies at plan time. */
export function validateDataActionReplies(
	part: FactoryPlannedPart,
	outputs: string[],
	rows: FactoryJudgeRow[]
): void {
	const actions = dataActionsForPart(part);
	if (actions.length === 0 || outputs.length === 0) return;
	for (const row of rows) {
		if (!isNonFailureRow(row)) continue;
		for (const action of actions) {
			const reply = row.actionReplies?.[action];
			if (!reply || typeof reply !== 'object' || Array.isArray(reply)) {
				throw new ExpectedCliError(
					`bad-row: row ${row.id} of ${part.unitId} is missing scripted actionReplies["${action}"] for outputs [${outputs.join(', ')}].`
				);
			}
			const missing = outputs.filter((key) => !(key in reply));
			if (missing.length > 0) {
				throw new ExpectedCliError(
					`bad-row: row ${row.id} of ${part.unitId} actionReplies["${action}"] is missing declared output keys [${missing.join(', ')}] (expected [${outputs.join(', ')}]).`
				);
			}
			const wrong = Object.keys(reply).filter((key) => !outputs.includes(key));
			if (wrong.length > 0) {
				throw new ExpectedCliError(
					`bad-row: row ${row.id} of ${part.unitId} actionReplies["${action}"] has wrong keys [${wrong.join(', ')}] (expected [${outputs.join(', ')}]).`
				);
			}
		}
	}
}
