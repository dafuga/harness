import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { E2eConfigError } from '../../validators/verification-evidence/E2eConfigError';
import type { BudgetEvaluationReport, BudgetFile, PerfBaselineFile } from './e2eBudget.types';
import { renderBudgetMarkdown } from './e2eBudgetEvaluator';

const BASELINE_FILE_PATTERN = /^network-perf-baseline-(.+)\.json$/;

/** Read and validate a v2 network-budgets.json file from disk. */
export async function loadBudgetFile(filePath: string): Promise<BudgetFile> {
	const raw = await readFile(filePath, 'utf8');
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		throw new E2eConfigError(`Failed to parse budget file ${filePath}: ${message}`);
	}
	if (!parsed || typeof parsed !== 'object' || (parsed as BudgetFile).version !== 2) {
		throw new E2eConfigError(`Budget file ${filePath} must declare version: 2.`);
	}
	return parsed as BudgetFile;
}

/** Load all network-perf-baseline-<engine>.json files across one or more directories. */
export async function loadPerfBaselines(dirs: readonly string[]): Promise<PerfBaselineFile[]> {
	const results: PerfBaselineFile[] = [];
	for (const dir of dirs) {
		let entries: string[];
		try {
			entries = await readdir(dir);
		} catch {
			continue;
		}
		for (const name of entries.sort()) {
			if (!BASELINE_FILE_PATTERN.test(name)) continue;
			const content = await readFile(join(dir, name), 'utf8');
			results.push(JSON.parse(content) as PerfBaselineFile);
		}
	}
	return results;
}

/** Write budget-report.json and budget-report.md into the artifacts directory. */
export async function writeBudgetReportArtifacts(
	artifactsDir: string,
	report: BudgetEvaluationReport
): Promise<{ jsonPath: string; mdPath: string }> {
	await mkdir(artifactsDir, { recursive: true });
	const jsonPath = join(artifactsDir, 'budget-report.json');
	const mdPath = join(artifactsDir, 'budget-report.md');
	await writeFile(jsonPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
	await writeFile(mdPath, renderBudgetMarkdown(report), 'utf8');
	return { jsonPath, mdPath };
}
