// @harness-uid u_vbyg34lirp
import type { LockedRow, RowShadowResult } from './shadowTypes';

const INTERACTIVE_ACTIONS = new Set(['click', 'selectOption', 'fill', 'press', 'historyBack']);

export function detectLaneFault(unitId: string, row: LockedRow): RowShadowResult | null {
	if ((row.evidence?.lane ?? 'node') !== 'node') return null;
	const actions = row.browser?.actions ?? [];
	const interactive = actions.find((a) => INTERACTIVE_ACTIONS.has(a.kind));
	if (!interactive) return null;
	return {
		unitId,
		caseId: row.caseId ?? 'unnamed',
		lane: 'node',
		verdict: 'contract-defect',
		stage: 'action',
		reason: `Node-lane contract check declares interactive browser action (${interactive.kind}).`
	};
}
