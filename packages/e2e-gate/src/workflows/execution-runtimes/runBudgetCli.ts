import { writeFile } from 'node:fs/promises';
import type { E2eBudgetMode } from '../../validators/verification-evidence/E2eConfig.types';
import { E2eConfigError } from '../../validators/verification-evidence/E2eConfigError';
import {
	evaluateBudgets,
	proposeBudgetFile,
	renderBudgetMarkdown
} from '../../services/verification-evidence/e2eBudgetEvaluator';
import {
	loadBudgetFile,
	loadPerfBaselines,
	writeBudgetReportArtifacts
} from '../../services/verification-evidence/e2eBudgetIo';
import type { BudgetCliArgs } from './e2eCli.types';

function readAllFlags(argv: readonly string[], name: string): string[] {
	const values: string[] = [];
	for (let i = 0; i < argv.length; i += 1) {
		if (argv[i] === name && argv[i + 1]) values.push(argv[i + 1]);
	}
	return values;
}

function readMode(argv: readonly string[]): E2eBudgetMode {
	const eq = argv.find((arg) => arg.startsWith('--mode='));
	const raw = eq ? eq.slice('--mode='.length) : (readAllFlags(argv, '--mode')[0] ?? 'warn');
	if (raw !== 'warn' && raw !== 'fail') {
		throw new E2eConfigError(`Invalid --mode "${raw}". Use "warn" or "fail".`);
	}
	return raw;
}

/** Parse CLI arguments for the standalone e2e-budget-gate command. */
export function parseBudgetCliArgs(argv: readonly string[]): BudgetCliArgs {
	const perfDirs = readAllFlags(argv, '--perf-dir');
	return {
		budgetFile: readAllFlags(argv, '--budget-file')[0] ?? 'docs/perf/network-budgets.json',
		perfDirs: perfDirs.length > 0 ? perfDirs : ['/artifacts/perf'],
		artifactsDir: readAllFlags(argv, '--artifacts-dir')[0] ?? '/artifacts',
		mode: readMode(argv),
		propose: argv.includes('--propose'),
		markdown: argv.includes('--markdown')
	};
}

/** Execute the standalone e2e-budget-gate evaluation and return exit code (0 or 1). */
export async function runBudgetCli(argv: readonly string[]): Promise<number> {
	const args = parseBudgetCliArgs(argv);
	const baselines = await loadPerfBaselines(args.perfDirs);
	if (args.propose) {
		const proposed = proposeBudgetFile(baselines);
		await writeFile(args.budgetFile, `${JSON.stringify(proposed, null, 2)}\n`, 'utf8');
		console.log(
			`Wrote proposed budget file to ${args.budgetFile} (${proposed.budgets.length} rows).`
		);
		return 0;
	}
	const budgetFile = await loadBudgetFile(args.budgetFile);
	const report = evaluateBudgets(budgetFile, baselines, args.mode);
	await writeBudgetReportArtifacts(args.artifactsDir, report);
	const markdown = renderBudgetMarkdown(report);
	if (args.markdown) console.log(markdown);
	else {
		console.log(
			`[e2e-budget-gate] mode=${report.mode} ok=${report.ok} pass=${report.counts.pass} warn=${report.counts.warn} known-miss=${report.counts.knownMiss} miss=${report.counts.miss} missing=${report.counts.missing}`
		);
	}
	return report.ok ? 0 : 1;
}
