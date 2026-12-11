// @harness-uid u_qjta3ajyem
import type {
	BinaryMetrics,
	CalibrationBucket,
	LatencyStats,
	ScoredOutcome,
	TrialSideBySideReport
} from './metrics.types';

export function percentile(values: readonly number[], pct: number): number {
	if (values.length === 0) return 0;
	const sorted = [...values].sort((a, b) => a - b);
	const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((pct / 100) * sorted.length) - 1));
	return Number(sorted[idx].toFixed(2));
}

export function summarizeLatency(values: readonly number[]): LatencyStats {
	if (values.length === 0) return { p50Ms: 0, p95Ms: 0, meanMs: 0 };
	const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
	return {
		p50Ms: percentile(values, 50),
		p95Ms: percentile(values, 95),
		meanMs: Number(mean.toFixed(2))
	};
}

export function roundRate(numerator: number, denominator: number): number {
	if (denominator <= 0) return 0;
	return Number((numerator / denominator).toFixed(4));
}

export function computeBinaryMetrics(
	pairs: readonly { expected: boolean; predicted: boolean }[]
): BinaryMetrics {
	let tp = 0;
	let fp = 0;
	let tn = 0;
	let fn = 0;
	for (const { expected, predicted } of pairs) {
		if (expected && predicted) tp += 1;
		else if (!expected && predicted) fp += 1;
		else if (!expected && !predicted) tn += 1;
		else fn += 1;
	}
	return {
		accuracy: roundRate(tp + tn, pairs.length),
		precision: roundRate(tp, tp + fp),
		recall: roundRate(tp, tp + fn),
		falsePositiveRate: roundRate(fp, fp + tn),
		falseNegativeRate: roundRate(fn, fn + tp)
	};
}

export function buildCalibrationBuckets(outcomes: readonly ScoredOutcome[]): CalibrationBucket[] {
	const edges = [
		{ label: '0.0-0.5', min: 0, max: 0.5 },
		{ label: '0.5-0.8', min: 0.5, max: 0.8 },
		{ label: '0.8-1.0', min: 0.8, max: 1.01 }
	];
	return edges.map(({ label, min, max }) => {
		const bucket = outcomes.filter((o) => o.confidence >= min && o.confidence < max);
		const meanConfidence =
			bucket.length === 0
				? 0
				: Number((bucket.reduce((s, o) => s + o.confidence, 0) / bucket.length).toFixed(4));
		const correct = bucket.filter((o) => o.correct).length;
		return {
			bucket: label,
			count: bucket.length,
			meanConfidence,
			accuracy: roundRate(correct, bucket.length)
		};
	});
}

export function formatTrialReportMarkdown(report: TrialSideBySideReport): string {
	const mode = report.mock ? 'MOCK (no live API calls)' : 'LIVE (gemini-decision-1)';
	const extras = Object.entries(report.extraMetrics)
		.map(([k, v]) => `- ${k}: ${v}`)
		.join('\n');
	const lines = [
		`## Trial: ${report.trial} (${report.issue}) — ${mode}`,
		`- Cases: ${report.totalCases} | Agreement: ${(report.agreementRate * 100).toFixed(1)}%`,
		`- Accuracy: baseline ${(report.baselineAccuracy * 100).toFixed(1)}% vs Decisions ${(report.decisionsAccuracy * 100).toFixed(1)}%`,
		`- Latency p50/p95: baseline ${report.baselineLatency.p50Ms}/${report.baselineLatency.p95Ms}ms vs Decisions ${report.decisionsLatency.p50Ms}/${report.decisionsLatency.p95Ms}ms`,
		`- Cost per 100: baseline $${report.baselineCostPer100Usd.toFixed(4)} vs Decisions $${report.decisionsCostPer100Usd.toFixed(4)} (total $${report.decisionsTotalSpendUsd.toFixed(6)}, ${report.decisionsTotalInputTokens} input tokens)`
	];
	if (extras) lines.push(extras);
	lines.push(`- Disagreements: ${report.disagreements.length}`);
	return lines.join('\n');
}
