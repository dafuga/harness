import { ExpectedCliError } from '../src/core/errors';
import { createFakeIssueOpener } from '../src/commands/development-tooling/factory-command/factoryBuildIssue';
import { PageDecisionsGateService } from '../src/services/agents-providers/PageDecisionsGateService';
import { costUsdForInputTokens } from '../src/services/agents-providers/gemini-decisions-service/geminiDecisionsLedger';
import { computeBinaryMetrics, summarizeLatency } from './gemini-decisions-trials/metrics';
import { formatHubPageSpikeMarkdown } from './gemini-decisions-page-spike/formatSpikeReport';
import { loadHubPageSpikeCases } from './gemini-decisions-page-spike/hubPageFixtures';
import type {
	HubPageSpikeReport,
	HubPageSpikeRow,
	ParsedSpikeArgs,
	SpikeRunOptions
} from './gemini-decisions-page-spike/hubPageFixtures.types';

const DEFAULT_MAX_RUN_USD = 0.25;

export function parseSpikeArgs(argv: readonly string[]): ParsedSpikeArgs {
	let live = false;
	let json = false;
	let fileIssues = false;
	let maxRunUsd = DEFAULT_MAX_RUN_USD;
	for (let i = 0; i < argv.length; i += 1) {
		const arg = argv[i];
		if (arg === '--live') live = true;
		else if (arg === '--json') json = true;
		else if (arg === '--file-issues') fileIssues = true;
		else if (arg === '--max-usd' && argv[i + 1]) maxRunUsd = Number(argv[++i]);
		else if (arg.startsWith('--')) throw new ExpectedCliError(`Unknown option "${arg}".`);
	}
	if (!Number.isFinite(maxRunUsd) || maxRunUsd <= 0) {
		throw new ExpectedCliError('--max-usd must be a positive number.');
	}
	return { live, json, fileIssues, maxRunUsd };
}

export async function runHubPageSpike(options: SpikeRunOptions = {}): Promise<HubPageSpikeReport> {
	const live = options.live === true;
	if (live && !(options.apiKey ?? process.env.GEMINI_API_KEY)) {
		throw new ExpectedCliError('Live mode (--live) requires GEMINI_API_KEY from Harness Vault.');
	}
	const root = options.root ?? process.cwd();
	const cases = loadHubPageSpikeCases(root);
	const gate = new PageDecisionsGateService({
		mock: !live,
		maxRunUsd: options.maxRunUsd ?? DEFAULT_MAX_RUN_USD,
		quotaLogPath: options.quotaLogPath,
		apiKey: options.apiKey,
		environment: options.environment,
		logger: options.logger,
		trial: 'hub-page-decisions-spike',
		fileFixItems: true,
		issueOpener: options.fileIssues && live ? undefined : createFakeIssueOpener()
	});
	const rows: HubPageSpikeRow[] = [];
	for (const item of cases) {
		const verdict = await gate.checkPage(item.input);
		rows.push({
			id: item.id,
			label: item.label,
			pageName: item.input.pageName,
			route: item.input.route,
			expectedPass: item.expectedPass,
			defectDescription: item.defectDescription,
			verdict,
			correct: verdict.passed === item.expectedPass
		});
	}
	const totalInputTokens = rows.reduce((sum, row) => sum + row.verdict.inputTokens, 0);
	const avgInputTokensPerCall = rows.length ? Math.round(totalInputTokens / rows.length) : 0;
	const actualTotalSpendUsd = Number(
		rows.reduce((sum, row) => sum + row.verdict.estimatedUsd, 0).toFixed(8)
	);
	return {
		mock: !live,
		totalCases: rows.length,
		knownGoodCount: rows.filter((r) => r.label === 'known-good').length,
		knownBadCount: rows.filter((r) => r.label === 'known-bad').length,
		metrics: computeBinaryMetrics(
			rows.map((r) => ({ expected: r.expectedPass, predicted: r.verdict.passed }))
		),
		latency: summarizeLatency(rows.map((r) => r.verdict.latencyMs)),
		avgInputTokensPerCall,
		estimatedLiveUsdPerCall: costUsdForInputTokens(avgInputTokensPerCall),
		actualTotalSpendUsd,
		totalInputTokens,
		rows
	};
}

async function main(): Promise<void> {
	const parsed = parseSpikeArgs(process.argv.slice(2));
	const report = await runHubPageSpike({
		live: parsed.live,
		fileIssues: parsed.fileIssues,
		maxRunUsd: parsed.maxRunUsd
	});
	console.log(parsed.json ? JSON.stringify(report, null, 2) : formatHubPageSpikeMarkdown(report));
}

const isEntrypoint = import.meta.url === `file://${process.argv[1]}`;
if (isEntrypoint) {
	main().catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : String(error));
		process.exitCode = 1;
	});
}
