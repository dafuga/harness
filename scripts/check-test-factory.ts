// @harness-uid u_sbz3zzk4fx
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { ExpectedCliError } from '../src/core/errors';
import { checkCommit, checkGit } from './shared-checks/checkGit';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import {
	DEFAULT_TEST_FACTORY_BUDGET_USD,
	DEFAULT_TEST_FACTORY_MAX_MODEL,
	configuredTestFactoryModel,
	factoriesFromGitDiff
} from './shared-checks/checkTestFactory';
import type {
	GateMode,
	TestFactoryGateEntry,
	TestFactoryGateOptions,
	TestFactoryGateSummary
} from './shared-checks/checkTestFactory.types';
import { runOneGateCase } from './shared-checks/runTestFactoryTarget';

export { factoriesFromGitDiff };

/** Run TestFactory in the requested modes for every target factory and return a pass/fail summary. */
export async function runTestFactoryGate(
	options: TestFactoryGateOptions
): Promise<TestFactoryGateSummary> {
	const maxModel =
		options.maxModel ?? process.env.HARNESS_TEST_FACTORY_MODEL ?? DEFAULT_TEST_FACTORY_MAX_MODEL;
	const budgetUsd = options.budgetUsd ?? DEFAULT_TEST_FACTORY_BUDGET_USD;
	const runner = options.runFactoryFn ?? runFactory;
	const results: TestFactoryGateEntry[] = [];
	const workDir = mkdtempSync(join(tmpdir(), 'harness-test-factory-gate-'));
	try {
		for (const factory of options.factories) {
			for (const mode of options.modes) {
				results.push(
					await runOneGateCase(
						{ root: options.root, outDir: workDir, factory, mode, maxModel, budgetUsd },
						runner
					)
				);
			}
		}
	} finally {
		rmSync(workDir, { recursive: true, force: true });
	}
	return {
		passed: results.every((entry) => entry.passed),
		factories: [...options.factories],
		modes: [...options.modes],
		maxModel,
		budgetUsd,
		results
	};
}

function discoverAllFactories(root: string): string[] {
	const dir = join(root, 'designs', 'factories');
	if (!existsSync(dir)) return [];
	return readdirSync(dir, { withFileTypes: true })
		.filter((entry) => entry.isDirectory() && existsSync(join(dir, entry.name, 'factory.json')))
		.map((entry) => entry.name)
		.sort();
}

function parseModes(value: string | undefined, liveConfigured: boolean): GateMode[] {
	if (!value) return liveConfigured ? ['mock', 'live'] : ['mock'];
	if (value === 'both') return ['mock', 'live'];
	if (value === 'mock' || value === 'live') return [value];
	throw new ExpectedCliError(`Expected --mode mock, live, or both; got "${value}".`);
}

function parseBudget(value: string | undefined): number {
	if (!value) return DEFAULT_TEST_FACTORY_BUDGET_USD;
	const parsed = Number(value);
	if (!Number.isFinite(parsed) || parsed <= 0) {
		throw new ExpectedCliError(`Expected positive --budget-usd; got "${value}".`);
	}
	return parsed;
}

function matchesCheckout(root: string, head: string): boolean {
	return head === checkCommit(root, 'HEAD') && !checkGit(root, ['status', '--porcelain']);
}

async function runCli(): Promise<number> {
	const { values } = parseArgs({
		args: process.argv.slice(2),
		options: {
			factory: { type: 'string', multiple: true },
			base: { type: 'string' },
			head: { type: 'string' },
			all: { type: 'boolean' },
			mode: { type: 'string' },
			'max-model': { type: 'string' },
			'budget-usd': { type: 'string' },
			json: { type: 'boolean' }
		}
	});
	const root = process.cwd();
	const pinnedHead = values.head && checkCommit(root, values.head);
	if (pinnedHead && !matchesCheckout(root, pinnedHead))
		throw new ExpectedCliError('Check out the requested factory gate head before running it.');
	const revision =
		values.base && pinnedHead
			? {
					base: checkCommit(root, values.base),
					head: pinnedHead,
					tree: checkGit(root, ['rev-parse', pinnedHead + '^{tree}'])
				}
			: undefined;
	const factories = values.all
		? discoverAllFactories(root)
		: values.factory?.length
			? [...new Set(values.factory)].sort()
			: factoriesFromGitDiff(
					root,
					revision?.base ?? values.base ?? 'origin/main',
					pinnedHead || 'HEAD'
				);
	const model = values['max-model'] ?? configuredTestFactoryModel();
	const summary = await runTestFactoryGate({
		root,
		factories,
		modes: parseModes(values.mode, Boolean(model)),
		maxModel: model,
		budgetUsd: parseBudget(values['budget-usd'])
	});
	if (revision && !matchesCheckout(root, revision.head))
		throw new ExpectedCliError('Factory gate checkout changed while testing.');
	if (values.json) console.log(JSON.stringify({ ...summary, revision }, null, 2));
	else printSummary(summary);
	return summary.passed ? 0 : 1;
}

function printSummary(summary: TestFactoryGateSummary): void {
	for (const r of summary.results) {
		const status = r.passed ? 'PASS' : 'FAIL';
		const detail = r.error ? ` — ${r.error}` : '';
		const print = r.passed ? console.log : console.error;
		print(
			`[test-factory] ${r.factory} (${r.mode}): ${status} ($${r.costUsd.toFixed(4)}, ${r.paidCalls} paid)${detail}`
		);
	}
	if (!summary.results.length) console.log('[test-factory] No changed factories to test.');
}

if (import.meta.main) {
	try {
		process.exitCode = await runCli();
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		process.exitCode = 1;
	}
}
