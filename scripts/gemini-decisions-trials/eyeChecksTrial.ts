// @harness-uid u_jxwe4kced2
import { GeminiDecisionsService } from '../../src/services/agents-providers/GeminiDecisionsService';
import type { DecisionInputPart } from '../../src/services/agents-providers/gemini-decisions-service/geminiDecisions.types';
import {
	buildCalibrationBuckets,
	computeBinaryMetrics,
	roundRate,
	summarizeLatency
} from './metrics';
import type {
	EyeCheckCase,
	EyeRowResult,
	TrialDisagreement,
	TrialRunOptions,
	TrialSideBySideReport
} from './metrics.types';

const TINY_PNG_BASE64 =
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

export const EYE_CHECK_REPLAY_CASES: readonly EyeCheckCase[] = [
	{
		id: 'eye-part-aligned-header',
		kind: 'part-vs-design',
		summary: 'Project overview header aligns with design crop padding and typography',
		promptContext:
			'Compare built part crop against approved design crop: header title, primary button, hairline.',
		imageBase64: TINY_PNG_BASE64,
		groundTruthPass: true,
		baselineHaikuPass: true,
		baselineLatencyMs: 1420,
		baselineCostUsd: 0.0042
	},
	{
		id: 'eye-part-clipped-pill',
		kind: 'part-vs-design',
		summary: 'Status pill overlaps right edge at 390px mobile width',
		promptContext:
			'Compare built mobile part crop against design crop: check for horizontal clipping on status pill.',
		imageBase64: TINY_PNG_BASE64,
		groundTruthPass: false,
		baselineHaikuPass: false,
		baselineLatencyMs: 1680,
		baselineCostUsd: 0.0046
	},
	{
		id: 'eye-part-subtle-contrast',
		kind: 'part-vs-design',
		summary: 'Muted subtitle uses low-contrast hex instead of --hx-muted token',
		promptContext: 'Compare built card subtitle color and spacing against design crop.',
		imageBase64: TINY_PNG_BASE64,
		groundTruthPass: false,
		baselineHaikuPass: true,
		baselineLatencyMs: 1510,
		baselineCostUsd: 0.0044
	},
	{
		id: 'eye-sheet-feedback-applied',
		kind: 'sheet-vs-feedback',
		summary: 'Design sheet moved inline form into modal dialog as requested',
		promptContext:
			'Feedback: remove inline settings form from overview and open in Modal. Verify sheet follows feedback.',
		imageBase64: TINY_PNG_BASE64,
		groundTruthPass: true,
		baselineHaikuPass: true,
		baselineLatencyMs: 1890,
		baselineCostUsd: 0.0051
	},
	{
		id: 'eye-sheet-feedback-missed',
		kind: 'sheet-vs-feedback',
		summary: 'Design sheet kept two filled primary buttons despite single-primary feedback',
		promptContext:
			'Feedback: keep at most one filled primary button above the main list. Verify sheet follows feedback.',
		imageBase64: TINY_PNG_BASE64,
		groundTruthPass: false,
		baselineHaikuPass: false,
		baselineLatencyMs: 1740,
		baselineCostUsd: 0.0049
	},
	{
		id: 'eye-part-borderline-spacing',
		kind: 'part-vs-design',
		summary: 'Row vertical padding matches 12px target within 1px rendering tolerance',
		promptContext:
			'Compare built list rows against design crop: check row height, separators, and right-aligned metadata.',
		imageBase64: TINY_PNG_BASE64,
		groundTruthPass: true,
		baselineHaikuPass: false,
		baselineLatencyMs: 1610,
		baselineCostUsd: 0.0045
	}
];

function buildEyeInput(item: EyeCheckCase): DecisionInputPart[] {
	return [
		{ type: 'text', text: `Kind: ${item.kind}\nCase: ${item.id}\n${item.promptContext}` },
		{ type: 'image', data: item.imageBase64, mime_type: 'image/png' }
	];
}

async function evaluateEyeCase(
	service: GeminiDecisionsService,
	item: EyeCheckCase
): Promise<EyeRowResult> {
	const res = await service.decide({
		trial: 'trial-1-eye-checks',
		input: buildEyeInput(item),
		questions: {
			passes_check: {
				type: 'noul',
				instructions: 'Does the built part or design sheet pass visual and feedback checks?'
			},
			fidelity: {
				type: 'score',
				instructions: 'Rate visual fidelity against the approved design.',
				criteria: ['Broken or misaligned', 'Minor drift', 'Matches design']
			}
		}
	});
	const answer = res.answers.passes_check;
	return {
		item,
		predictedPass: (answer?.noul ?? 0) >= 0.5,
		confidence: answer?.confidence ?? 0,
		latencyMs: res.latencyMs,
		spendUsd: res.estimatedUsd,
		inputTokens: res.inputTokens
	};
}

function summarizeEyeResults(rows: readonly EyeRowResult[], mock: boolean): TrialSideBySideReport {
	const base = computeBinaryMetrics(
		rows.map((r) => ({ expected: r.item.groundTruthPass, predicted: r.item.baselineHaikuPass }))
	);
	const dec = computeBinaryMetrics(
		rows.map((r) => ({ expected: r.item.groundTruthPass, predicted: r.predictedPass }))
	);
	const agreements = rows.filter((r) => r.predictedPass === r.item.baselineHaikuPass).length;
	const disagreements: TrialDisagreement[] = rows
		.filter((r) => r.predictedPass !== r.item.baselineHaikuPass)
		.map((r) => ({
			id: r.item.id,
			expected: r.item.groundTruthPass ? 'pass' : 'fail',
			baseline: r.item.baselineHaikuPass ? 'pass' : 'fail',
			decisions: r.predictedPass ? 'pass' : 'fail',
			confidence: r.confidence,
			summary: r.item.summary
		}));
	const totalSpend = rows.reduce((s, r) => s + r.spendUsd, 0);
	const baseCost = rows.reduce((s, r) => s + r.item.baselineCostUsd, 0);
	const scale = rows.length > 0 ? 100 / rows.length : 0;
	return {
		trial: 'eye-checks',
		issue: 'dafuga/harness#1455',
		mock,
		totalCases: rows.length,
		baselineAccuracy: base.accuracy,
		decisionsAccuracy: dec.accuracy,
		agreementRate: roundRate(agreements, rows.length),
		baselineLatency: summarizeLatency(rows.map((r) => r.item.baselineLatencyMs)),
		decisionsLatency: summarizeLatency(rows.map((r) => r.latencyMs)),
		baselineCostPer100Usd: Number((baseCost * scale).toFixed(6)),
		decisionsCostPer100Usd: Number((totalSpend * scale).toFixed(6)),
		decisionsTotalSpendUsd: Number(totalSpend.toFixed(6)),
		decisionsTotalInputTokens: rows.reduce((s, r) => s + r.inputTokens, 0),
		extraMetrics: {
			baselineFalsePassRate: base.falsePositiveRate,
			decisionsFalsePassRate: dec.falsePositiveRate,
			decisionsPrecision: dec.precision,
			decisionsRecall: dec.recall
		},
		calibration: buildCalibrationBuckets(
			rows.map((r) => ({
				correct: r.predictedPass === r.item.groundTruthPass,
				confidence: r.confidence
			}))
		),
		disagreements
	};
}

export async function runEyeChecksTrial(
	options: TrialRunOptions = {},
	cases: readonly EyeCheckCase[] = EYE_CHECK_REPLAY_CASES
): Promise<TrialSideBySideReport> {
	const mock = !options.live;
	const service = new GeminiDecisionsService({
		mock,
		maxRunUsd: options.maxRunUsd ?? 0.5,
		quotaLogPath: options.quotaLogPath,
		apiKey: options.apiKey,
		environment: options.environment,
		logger: options.logger
	});
	const rows: EyeRowResult[] = [];
	for (const item of cases) {
		rows.push(await evaluateEyeCase(service, item));
	}
	return summarizeEyeResults(rows, mock);
}
