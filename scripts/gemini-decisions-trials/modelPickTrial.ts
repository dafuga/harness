// @harness-uid u_ydmmeyw3fd
import { GeminiDecisionsService } from '../../src/services/agents-providers/GeminiDecisionsService';
import { parseTrackerModelStatus } from '../../src/utils/agents-providers/parseTrackerModelStatus';
import { pickTrackerModel } from '../../src/utils/agents-providers/pickTrackerModel';
import { buildCalibrationBuckets, roundRate, summarizeLatency } from './metrics';
import type {
	ModelPickCase,
	ModelPickRow,
	ModelTier,
	TrialDisagreement,
	TrialRunOptions,
	TrialSideBySideReport
} from './metrics.types';

const SAMPLE_MODEL_STATUS = [
	'## DEFAULT = GEMINI 4 NEON',
	'## Task-type rules',
	'| Task | Model |',
	'| --- | --- |',
	'| Coordinator | Opus 4.7, high |',
	'| Design | Opus 4.7, high |',
	'| Deploys | BuildFlexity: Opus 4.7, high; Others: Sonnet 4.7, medium |'
].join('\n');

export const MODEL_PICK_REPLAY_CASES: readonly ModelPickCase[] = [
	{
		id: 'pick-docs-typo',
		summary: 'Small mechanical README typo fix',
		item: { title: 'docs: fix typo in CLI help text', project: 'harness', task_type: 'simple' },
		expectedTier: 'small'
	},
	{
		id: 'pick-feature-service',
		summary: 'Standard service implementation with unit tests',
		item: { title: 'feat: add JSONL ledger reader for quota log', project: 'harness' },
		expectedTier: 'standard'
	},
	{
		id: 'pick-ui-design',
		summary: 'Design canvas artboard and layout review',
		item: {
			title: 'Design: Hub notification settings dialog',
			project: 'harness',
			task_type: 'design'
		},
		expectedTier: 'strong'
	},
	{
		id: 'pick-coordinator',
		summary: 'Multi-worker coordinator orchestration',
		item: {
			title: 'Coordinate release batch across 4 workers',
			project: 'harness',
			task_type: 'coordinator'
		},
		expectedTier: 'strong'
	},
	{
		id: 'pick-bf-deploy',
		summary: 'Production deploy for BuildFlexity',
		item: {
			title: 'Deploy BuildFlexity worker release to production',
			project: 'buildflexity',
			task_type: 'deploy'
		},
		expectedTier: 'strong'
	},
	{
		id: 'pick-hard-race',
		summary: 'Complex cross-process race condition debugging',
		item: {
			title: 'Fix intermittent deadlock in shared check queue',
			project: 'harness',
			task_type: 'hard'
		},
		expectedTier: 'strong'
	}
];

const TIER_RANK: Record<ModelTier, number> = { small: 0, standard: 1, strong: 2 };

function tierFromRungId(rungId: string): ModelTier {
	const id = rungId.toLowerCase();
	if (id.includes('opus') || id.includes('pro') || id.includes('max')) return 'strong';
	if (
		id.includes('haiku') ||
		id.includes('hydrogen') ||
		id.includes('flash') ||
		id.includes('mini')
	) {
		return 'small';
	}
	return 'standard';
}

function parseTierChoice(choice?: string): ModelTier {
	if (choice === 'small' || choice === 'standard' || choice === 'strong') return choice;
	return 'standard';
}

async function evaluateModelPickCase(
	service: GeminiDecisionsService,
	table: ReturnType<typeof parseTrackerModelStatus>,
	entry: ModelPickCase
): Promise<ModelPickRow> {
	const baseStart = performance.now();
	const picked = pickTrackerModel(entry.item, { taskTable: table });
	const baselineLatencyMs = Number((performance.now() - baseStart).toFixed(2));
	const baselineTier = tierFromRungId(picked.rung.id);

	const res = await service.decide({
		trial: 'trial-2-model-pick',
		input: `Title: ${entry.item.title ?? ''}\nProject: ${entry.item.project ?? ''}\nTask type: ${entry.item.task_type ?? 'inferred'}\nNotes: ${entry.item.notes ?? ''}`,
		questions: {
			model_tier: {
				type: 'choice',
				instructions:
					'Pick the minimum model tier that succeeds on the first attempt without escalation.',
				criteria: {
					small: 'Mechanical, tiny docs/chore edits',
					standard: 'Normal single-module feature or bug fix',
					strong: 'Design, coordinator, production deploy, or hard debugging'
				}
			}
		}
	});
	const ans = res.answers.model_tier;
	return {
		item: entry,
		baselineTier,
		decisionsTier: parseTierChoice(ans?.choice),
		baselineLatencyMs,
		decisionsLatencyMs: res.latencyMs,
		confidence: ans?.confidence ?? 0,
		spendUsd: res.estimatedUsd,
		inputTokens: res.inputTokens
	};
}

function summarizeModelPick(rows: readonly ModelPickRow[], mock: boolean): TrialSideBySideReport {
	const baseCorrect = rows.filter((r) => r.baselineTier === r.item.expectedTier).length;
	const decCorrect = rows.filter((r) => r.decisionsTier === r.item.expectedTier).length;
	const agreements = rows.filter((r) => r.decisionsTier === r.baselineTier).length;
	const decUnder = rows.filter(
		(r) => TIER_RANK[r.decisionsTier] < TIER_RANK[r.item.expectedTier]
	).length;
	const baseUnder = rows.filter(
		(r) => TIER_RANK[r.baselineTier] < TIER_RANK[r.item.expectedTier]
	).length;
	const decOver = rows.filter(
		(r) => TIER_RANK[r.decisionsTier] > TIER_RANK[r.item.expectedTier]
	).length;
	const disagreements: TrialDisagreement[] = rows
		.filter((r) => r.decisionsTier !== r.baselineTier)
		.map((r) => ({
			id: r.item.id,
			expected: r.item.expectedTier,
			baseline: r.baselineTier,
			decisions: r.decisionsTier,
			confidence: r.confidence,
			summary: r.item.summary
		}));
	const totalSpend = rows.reduce((s, r) => s + r.spendUsd, 0);
	const scale = rows.length > 0 ? 100 / rows.length : 0;
	return {
		trial: 'model-pick',
		issue: 'dafuga/harness#1456',
		mock,
		totalCases: rows.length,
		baselineAccuracy: roundRate(baseCorrect, rows.length),
		decisionsAccuracy: roundRate(decCorrect, rows.length),
		agreementRate: roundRate(agreements, rows.length),
		baselineLatency: summarizeLatency(rows.map((r) => r.baselineLatencyMs)),
		decisionsLatency: summarizeLatency(rows.map((r) => r.decisionsLatencyMs)),
		baselineCostPer100Usd: 0,
		decisionsCostPer100Usd: Number((totalSpend * scale).toFixed(6)),
		decisionsTotalSpendUsd: Number(totalSpend.toFixed(6)),
		decisionsTotalInputTokens: rows.reduce((s, r) => s + r.inputTokens, 0),
		extraMetrics: {
			baselineUnderProvisionRate: roundRate(baseUnder, rows.length),
			decisionsUnderProvisionRate: roundRate(decUnder, rows.length),
			decisionsOverProvisionRate: roundRate(decOver, rows.length)
		},
		calibration: buildCalibrationBuckets(
			rows.map((r) => ({
				correct: r.decisionsTier === r.item.expectedTier,
				confidence: r.confidence
			}))
		),
		disagreements
	};
}

export async function runModelPickTrial(
	options: TrialRunOptions = {},
	cases: readonly ModelPickCase[] = MODEL_PICK_REPLAY_CASES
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
	const table = parseTrackerModelStatus(SAMPLE_MODEL_STATUS);
	const rows: ModelPickRow[] = [];
	for (const entry of cases) {
		rows.push(await evaluateModelPickCase(service, table, entry));
	}
	return summarizeModelPick(rows, mock);
}
