// @harness-uid u_mvlhfwnjuy
import type { BrowserRowHost } from './browserRowHost';
import { fixtureToBrowserSpec } from './pipelineFixture';
import type { LockedRow, RowShadowResult } from './shadowTypes';

/** Browser-lane row: a structured `browser` spec, else the pipeline `fixture`, else not-expressible. */
export async function runBrowserLaneRow(
	host: BrowserRowHost,
	unitId: string,
	row: LockedRow
): Promise<RowShadowResult> {
	const caseId = row.caseId ?? 'unnamed';
	const base = { unitId, caseId, lane: 'browser' as const };
	if (row.browser) return host.runRow(unitId, caseId, row.browser, row.evidence);
	if (row.fixture === undefined || row.fixture === null) {
		return {
			...base,
			verdict: 'not-expressible',
			reason: 'Browser contract check lacks a structured browser spec or fixture.'
		};
	}
	const mapped = fixtureToBrowserSpec(row.fixture);
	if (!mapped.ok) {
		return { ...base, verdict: 'not-expressible', stage: 'bind/setup', reason: mapped.reason };
	}
	return host.runRow(unitId, caseId, mapped.spec, row.evidence);
}
