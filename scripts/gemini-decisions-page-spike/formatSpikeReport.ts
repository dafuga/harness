import type { HubPageSpikeReport } from './hubPageFixtures.types';

function pct(value: number): string {
	return `${(value * 100).toFixed(1)}%`;
}

export function formatHubPageSpikeMarkdown(report: HubPageSpikeReport): string {
	const mode = report.mock ? 'MOCK (no live API calls)' : 'LIVE (Gemini Decisions API)';
	const lines = [
		'## Hub 10-Page Gemini Decisions Spike',
		`- Mode: ${mode}`,
		`- Cases: ${report.totalCases} (${report.knownGoodCount} known-good, ${report.knownBadCount} known-bad)`,
		`- Accuracy: ${pct(report.metrics.accuracy)} | Precision: ${pct(report.metrics.precision)} | Recall: ${pct(report.metrics.recall)} | False-pass rate: ${pct(report.metrics.falsePositiveRate)}`,
		`- Avg input tokens / page call: ${report.avgInputTokensPerCall} (~$${report.estimatedLiveUsdPerCall.toFixed(6)} live USD / page)`,
		`- Actual spend: $${report.actualTotalSpendUsd.toFixed(6)} | Latency p50/p95: ${report.latency.p50Ms}ms / ${report.latency.p95Ms}ms`,
		'',
		'| Case | Group | Expected | Verdict | Conf | Fix Item | Reason |',
		'| --- | --- | --- | --- | --- | --- | --- |'
	];
	for (const row of report.rows) {
		const exp = row.expectedPass ? 'yes' : 'no';
		const fix = row.verdict.fixItem ? row.verdict.fixItem.id : '-';
		lines.push(
			`| ${row.id} | ${row.label} | ${exp} | ${row.verdict.yesNo} | ${row.verdict.confidence.toFixed(2)} | ${fix} | ${row.verdict.reason} |`
		);
	}
	return lines.join('\n');
}
