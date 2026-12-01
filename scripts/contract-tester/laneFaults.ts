import type { LockedRow, RowShadowResult } from './shadowTypes';

const INTERACTIVE_ACTIONS = new Set(['click', 'selectOption', 'fill', 'press', 'historyBack']);

/**
 * The lane that decides a row. A row declared for the node lane that has no `ssr` render data but
 * carries browser data (a `fixture` or a `browser` spec) can only be decided by mounting it, so
 * the browser lane decides it; the result keeps the declared lane and names the deciding one.
 */
export function decidingLane(row: LockedRow): 'node' | 'browser' {
	if (row.evidence?.lane === 'browser') return 'browser';
	const mountable =
		row.browser !== undefined || (row.fixture !== undefined && row.fixture !== null);
	return row.ssr === undefined && mountable ? 'browser' : 'node';
}

/**
 * A node-lane row that also declares interactive browser actions contradicts itself. The router
 * asks this only for rows the node lane decides (see `decidingLane`): a row with `ssr` cannot
 * click, and a row without `ssr` that has browser data never reaches this check.
 */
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
