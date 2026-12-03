// @harness-uid u_e34rvrzgdu
import type { ModuleShadowSummary, RowShadowResult, ShadowVerdict } from './shadowTypes';

export function countVerdicts(rows: RowShadowResult[]): Record<ShadowVerdict, number> {
	const counts = { proven: 0, refused: 0, 'contract-defect': 0, 'not-expressible': 0, timeout: 0 };
	for (const row of rows) counts[row.verdict]++;
	return counts;
}

/** Adds an empty summary, marked missing, for each requested unit that no task document names. */
export function withMissingUnits(
	summaries: ModuleShadowSummary[],
	requested?: Set<string>
): ModuleShadowSummary[] {
	const seen = new Set(summaries.map((summary) => summary.unitId));
	const missing = [...(requested ?? [])].filter((unitId) => !seen.has(unitId)).sort();
	const empty = { total: 0, expressible: 0, proven: 0, refused: 0, contractDefect: 0 };
	return [
		...summaries,
		...missing.map((unitId) => ({
			unitId,
			...empty,
			timedOut: 0,
			notExpressible: 0,
			verdicts: countVerdicts([]),
			missing: true,
			rows: []
		}))
	];
}

/**
 * Why a `--require-all` run fails: one line per unit that is not fully proven by the tester.
 * Empty only when at least one unit was checked and every row of every unit is `proven`.
 */
export function requireAllFailures(summaries: ModuleShadowSummary[]): string[] {
	if (summaries.length === 0) return ['No unit was checked.'];
	return summaries.flatMap((summary) => {
		if (summary.missing) return [`${summary.unitId}: no task document names this unit.`];
		if (summary.total === 0) return [`${summary.unitId}: the task document has no rows.`];
		if (summary.proven === summary.total) return [];
		const open = Object.entries(summary.verdicts)
			.filter(([verdict, count]) => verdict !== 'proven' && count > 0)
			.map(([verdict, count]) => `${count} ${verdict}`);
		return [`${summary.unitId}: ${summary.proven}/${summary.total} proven; ${open.join(', ')}.`];
	});
}
