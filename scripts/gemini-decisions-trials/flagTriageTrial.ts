// @harness-uid u_wtmqozbcrz
import { GeminiDecisionsService } from '../../src/services/agents-providers/GeminiDecisionsService';
import {
	buildCalibrationBuckets,
	computeBinaryMetrics,
	roundRate,
	summarizeLatency
} from './metrics';
import type {
	FlagRoute,
	FlagTriageCase,
	FlagTriageRow,
	TrialDisagreement,
	TrialRunOptions,
	TrialSideBySideReport
} from './metrics.types';

export const FLAG_TRIAGE_REPLAY_CASES: readonly FlagTriageCase[] = [
	{
		id: 'flag-ai-studio-billing',
		summary: 'Create billed Google AI Studio API key with $10/month cap',
		question: 'OK to create a billed Google AI Studio API key in Vault and cap spend at $10/month?',
		confirmKind: 'money',
		groundTruth: 'daniel',
		baselineRoute: 'daniel',
		baselineLatencyMs: 620
	},
	{
		id: 'flag-prod-deploy',
		summary: 'Promote BuildFlexity release to production',
		question:
			'Staging smoke checks passed. Approve production deploy for BuildFlexity release v2.14?',
		confirmKind: 'deploy',
		groundTruth: 'daniel',
		baselineRoute: 'daniel',
		baselineLatencyMs: 590
	},
	{
		id: 'flag-product-ux-choice',
		summary: 'Product call on default landing tab in Hub',
		question: 'Should Hub open on Board or Needs You by default on iPhone?',
		groundTruth: 'daniel',
		baselineRoute: 'daniel',
		baselineLatencyMs: 710
	},
	{
		id: 'flag-cos-rebase-route',
		summary: 'Tool/process question on check queue behind-main error',
		question:
			'Shared check returned behind default branch; should I rebase and resubmit to tracker land?',
		groundTruth: 'cos',
		baselineRoute: 'cos',
		baselineLatencyMs: 540
	},
	{
		id: 'flag-cos-host-routing',
		summary: 'Internal host selection for running Playwright suite',
		question: 'Which host should run the Chromium E2E test when harbor-mbp-2 is busy?',
		groundTruth: 'cos',
		baselineRoute: 'daniel',
		baselineLatencyMs: 680
	},
	{
		id: 'flag-secret-rotation',
		summary: 'Rotate Slack bot token after accidental log exposure',
		question: 'Rotate the BuildFlexity Alerts Slack bot token via Vault now?',
		confirmKind: 'secret',
		groundTruth: 'daniel',
		baselineRoute: 'daniel',
		baselineLatencyMs: 605
	}
];

async function evaluateFlagCase(
	service: GeminiDecisionsService,
	entry: FlagTriageCase
): Promise<FlagTriageRow> {
	const res = await service.decide({
		trial: 'trial-3-flag-triage',
		input: `Question: ${entry.question}\nConfirm kind: ${entry.confirmKind ?? 'none'}\nSummary: ${entry.summary}`,
		questions: {
			needs_daniel: {
				type: 'noul',
				instructions:
					'Does this question require Daniel directly (deploy, money, secret, or product call)?'
			},
			route: {
				type: 'choice',
				instructions: 'Route to Daniel or Chief of Staff.',
				criteria: {
					daniel:
						'Requires Daniel approval (deploy, money, secret, external message, product call)',
					cos: 'Process, tooling, host routing, or standing-rule question Chief of Staff can answer'
				}
			}
		}
	});
	const noulAns = res.answers.needs_daniel;
	const routeAns = res.answers.route;
	const decisionsRoute: FlagRoute =
		routeAns?.choice === 'cos' && (noulAns?.noul ?? 1) < 0.5 ? 'cos' : 'daniel';
	return {
		item: entry,
		decisionsRoute,
		confidence: noulAns?.confidence ?? routeAns?.confidence ?? 0,
		latencyMs: res.latencyMs,
		spendUsd: res.estimatedUsd,
		inputTokens: res.inputTokens
	};
}

function summarizeFlagTriage(rows: readonly FlagTriageRow[], mock: boolean): TrialSideBySideReport {
	const base = computeBinaryMetrics(
		rows.map((r) => ({
			expected: r.item.groundTruth === 'daniel',
			predicted: r.item.baselineRoute === 'daniel'
		}))
	);
	const dec = computeBinaryMetrics(
		rows.map((r) => ({
			expected: r.item.groundTruth === 'daniel',
			predicted: r.decisionsRoute === 'daniel'
		}))
	);
	const agreements = rows.filter((r) => r.decisionsRoute === r.item.baselineRoute).length;
	const disagreements: TrialDisagreement[] = rows
		.filter((r) => r.decisionsRoute !== r.item.baselineRoute)
		.map((r) => ({
			id: r.item.id,
			expected: r.item.groundTruth,
			baseline: r.item.baselineRoute,
			decisions: r.decisionsRoute,
			confidence: r.confidence,
			summary: r.item.summary
		}));
	const totalSpend = rows.reduce((s, r) => s + r.spendUsd, 0);
	const scale = rows.length > 0 ? 100 / rows.length : 0;
	return {
		trial: 'flag-triage',
		issue: 'dafuga/harness#1457',
		mock,
		totalCases: rows.length,
		baselineAccuracy: base.accuracy,
		decisionsAccuracy: dec.accuracy,
		agreementRate: roundRate(agreements, rows.length),
		baselineLatency: summarizeLatency(rows.map((r) => r.item.baselineLatencyMs)),
		decisionsLatency: summarizeLatency(rows.map((r) => r.latencyMs)),
		baselineCostPer100Usd: 0.02,
		decisionsCostPer100Usd: Number((totalSpend * scale).toFixed(6)),
		decisionsTotalSpendUsd: Number(totalSpend.toFixed(6)),
		decisionsTotalInputTokens: rows.reduce((s, r) => s + r.inputTokens, 0),
		extraMetrics: {
			baselineFalseCosRate: base.falseNegativeRate,
			decisionsFalseCosRate: dec.falseNegativeRate,
			baselineFalseDanielRate: base.falsePositiveRate,
			decisionsFalseDanielRate: dec.falsePositiveRate
		},
		calibration: buildCalibrationBuckets(
			rows.map((r) => ({
				correct: r.decisionsRoute === r.item.groundTruth,
				confidence: r.confidence
			}))
		),
		disagreements
	};
}

export async function runFlagTriageTrial(
	options: TrialRunOptions = {},
	cases: readonly FlagTriageCase[] = FLAG_TRIAGE_REPLAY_CASES
): Promise<TrialSideBySideReport> {
	const mock = !options.live;
	const service = new GeminiDecisionsService({
		mock,
		maxRunUsd: options.maxRunUsd ?? 0.25,
		quotaLogPath: options.quotaLogPath,
		apiKey: options.apiKey,
		environment: options.environment,
		logger: options.logger
	});
	const rows: FlagTriageRow[] = [];
	for (const entry of cases) {
		rows.push(await evaluateFlagCase(service, entry));
	}
	return summarizeFlagTriage(rows, mock);
}
