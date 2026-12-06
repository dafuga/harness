import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import type { Command } from 'commander';
import { canonicalModelKey, collectRunSignals } from '../../utils/agents-providers/modelRunSignals';
import type {
	QuotaIntervalTokens,
	TrackerSignalItemInput,
	TrackerSignalRunInput
} from '../../utils/agents-providers/modelRunSignals.types';
import { fitQuotaWeights, parseQuotaLog } from '../../utils/agents-providers/modelQuotaRegression';
import { buildModelScorecard } from '../../utils/agents-providers/modelScorecard';
import { formatModelScorecardTable } from '../../utils/agents-providers/modelScorecardFormat';
import { mockModelScorecard } from '../../utils/agents-providers/modelScorecardMock';

interface ScorecardCliOptions {
	json?: boolean;
	byKind?: boolean;
	quotaLog?: string;
	runsFile?: string;
	itemsFile?: string;
	mock?: boolean;
}

function defaultQuotaLogPath(): string {
	return join(homedir(), 'chief-of-staff', 'state', 'quota-log.txt');
}

function readJsonFile<T>(filePath: string): T {
	return JSON.parse(readFileSync(filePath, 'utf8')) as T;
}

function loadLiveRuns(): { runs: TrackerSignalRunInput[]; source: string } {
	try {
		const out = execFileSync('tracker', ['runs', '--json'], {
			encoding: 'utf8',
			maxBuffer: 32 * 1024 * 1024
		});
		return { runs: JSON.parse(out) as TrackerSignalRunInput[], source: 'tracker runs --json' };
	} catch {
		return { runs: [], source: 'tracker runs (unavailable)' };
	}
}

function loadLiveItems(): TrackerSignalItemInput[] {
	try {
		const out = execFileSync('tracker', ['list', '--json'], {
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore'],
			maxBuffer: 32 * 1024 * 1024
		});
		const parsed = JSON.parse(out) as
			| { items?: TrackerSignalItemInput[] }
			| TrackerSignalItemInput[];
		return Array.isArray(parsed) ? parsed : (parsed.items ?? []);
	} catch {
		return [];
	}
}

function runTotalTokens(run: TrackerSignalRunInput): number {
	return (
		(run.input_tokens ?? 0) +
		(run.output_tokens ?? 0) +
		(run.cache_read_tokens ?? 0) +
		(run.cache_write_tokens ?? 0)
	);
}

function tokensInInterval(
	runs: readonly TrackerSignalRunInput[],
	start: number,
	end: number
): Record<string, number> {
	const tokensByModel: Record<string, number> = {};
	for (const run of runs) {
		const ts = run.ended_at ?? run.started_at ?? run.queued_at ?? 0;
		const total = runTotalTokens(run);
		if (ts < start || ts > end || total <= 0) continue;
		const key = canonicalModelKey(run.model, run.effort);
		tokensByModel[key] = (tokensByModel[key] ?? 0) + total;
	}
	return tokensByModel;
}

function buildIntervalTokens(
	runs: readonly TrackerSignalRunInput[],
	samples: ReturnType<typeof parseQuotaLog>
): QuotaIntervalTokens[] {
	const intervals: QuotaIntervalTokens[] = [];
	for (let i = 1; i < samples.length; i++) {
		const start = samples[i - 1].at;
		const end = samples[i].at;
		intervals.push({ start, end, tokensByModel: tokensInInterval(runs, start, end) });
	}
	return intervals;
}

function resolveItems(options: ScorecardCliOptions): {
	items: TrackerSignalItemInput[];
	source?: string;
} {
	if (options.itemsFile) {
		return {
			items: readJsonFile<TrackerSignalItemInput[]>(options.itemsFile),
			source: options.itemsFile
		};
	}
	if (options.runsFile) return { items: [] };
	const items = loadLiveItems();
	return items.length ? { items, source: 'tracker list --json' } : { items: [] };
}

function runScorecard(options: ScorecardCliOptions): void {
	if (options.mock) {
		const scorecard = mockModelScorecard();
		console.log(
			options.json ? JSON.stringify(scorecard, null, 2) : formatModelScorecardTable(scorecard)
		);
		return;
	}
	const loaded = options.runsFile
		? { runs: readJsonFile<TrackerSignalRunInput[]>(options.runsFile), source: options.runsFile }
		: loadLiveRuns();
	const resolvedItems = resolveItems(options);
	const quotaPath = options.quotaLog ?? defaultQuotaLogPath();
	const samples = existsSync(quotaPath) ? parseQuotaLog(readFileSync(quotaPath, 'utf8')) : [];
	const dataSources = [
		loaded.source,
		...(resolvedItems.source ? [resolvedItems.source] : []),
		...(samples.length ? [quotaPath] : [])
	];
	const quotaFit = fitQuotaWeights(samples, buildIntervalTokens(loaded.runs, samples));
	const signals = collectRunSignals({
		runs: loaded.runs,
		items: resolvedItems.items,
		quotaWeights: quotaFit.weights
	});
	const scorecard = buildModelScorecard(signals, quotaFit, {
		byKind: Boolean(options.byKind),
		dataSources
	});
	console.log(
		options.json ? JSON.stringify(scorecard, null, 2) : formatModelScorecardTable(scorecard)
	);
}

/** CLI command family for `harness models scorecard`. */
export class ModelsCommand {
	register(program: Command): void {
		const models = program.command('models').description('Model scorecard and routing analytics');
		models
			.command('scorecard')
			.description('Print model scorecard table across A/B arms and task kinds (read-only)')
			.option('--json', 'Output machine-readable JSON')
			.option('--by-kind', 'Group rows by arm/model and task kind')
			.option('--quota-log <path>', 'Path to 30-min quota-log.txt samples')
			.option('--runs-file <path>', 'Read runs from a JSON file instead of live tracker')
			.option('--items-file <path>', 'Read items from a JSON file instead of live tracker')
			.option('--mock', 'Use deterministic mock fixtures (zero tracker/network calls)')
			.action((options: ScorecardCliOptions) => runScorecard(options));
	}
}
