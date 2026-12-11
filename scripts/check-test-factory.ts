// @harness-uid u_sbz3zzk4fx
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { ExpectedCliError } from '../src/core/errors';
import type {
	FactoryRunOptions,
	FactoryRunReceipt
} from '../src/commands/development-tooling/factory-command/factoryRun.types';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import {
	DEFAULT_TEST_FACTORY_BUDGET_USD,
	DEFAULT_TEST_FACTORY_MAX_MODEL,
	factoriesFromGitDiff,
	validateTargetFactoryFile
} from './shared-checks/checkTestFactory';
import type {
	GateMode,
	TestFactoryGateEntry,
	TestFactoryGateOptions,
	TestFactoryGateSummary
} from './shared-checks/checkTestFactory.types';

export { factoriesFromGitDiff };

/** Run TestFactory in the requested modes for every target factory and return a pass/fail summary. */
export async function runTestFactoryGate(
	options: TestFactoryGateOptions
): Promise<TestFactoryGateSummary> {
	const maxModel = options.maxModel ?? DEFAULT_TEST_FACTORY_MAX_MODEL;
	const budgetUsd = options.budgetUsd ?? DEFAULT_TEST_FACTORY_BUDGET_USD;
	const runner = options.runFactoryFn ?? runFactory;
	const results: TestFactoryGateEntry[] = [];
	const workDir = mkdtempSync(join(tmpdir(), 'harness-test-factory-gate-'));
	try {
		for (const factory of options.factories) {
			for (const mode of options.modes) {
				results.push(
					await runOneGateCase(
						{ root: options.root, workDir, factory, mode, maxModel, budgetUsd },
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

async function runOneGateCase(
	ctx: {
		root: string;
		workDir: string;
		factory: string;
		mode: GateMode;
		maxModel: string;
		budgetUsd: number;
	},
	runner: (name: string, options: FactoryRunOptions) => Promise<FactoryRunReceipt>
): Promise<TestFactoryGateEntry> {
	const isMock = ctx.mode === 'mock';
	const targetPath = `designs/factories/${ctx.factory}/factory.json`;
	const targetError = validateTargetFactoryFile(ctx.root, targetPath);
	if (targetError) {
		return {
			factory: ctx.factory,
			mode: ctx.mode,
			passed: false,
			costUsd: 0,
			paidCalls: 0,
			error: targetError
		};
	}
	try {
		const receipt = await runner('TestFactory', {
			root: ctx.root,
			outDir: join(ctx.workDir, ctx.factory, ctx.mode),
			mock: isMock,
			flow: isMock ? 'mock-test' : 'ai-test',
			budgetUsd: isMock ? undefined : ctx.budgetUsd,
			maxModel: isMock ? undefined : ctx.maxModel,
			inputs: {
				targetType: 'factory',
				targetPath,
				sampleInput: { content: 'ok', item: ctx.factory, environment: ctx.mode },
				mode: isMock ? 'mock' : 'ai',
				budgetUsd: isMock ? 0 : ctx.budgetUsd
			}
		});
		const error = verifyReceipt(receipt, ctx.mode, ctx.budgetUsd);
		return {
			factory: ctx.factory,
			mode: ctx.mode,
			passed: !error,
			costUsd: receipt.costUsd,
			paidCalls: receipt.paidCalls,
			stoppedAt: receipt.stoppedAt,
			error
		};
	} catch (caught) {
		return {
			factory: ctx.factory,
			mode: ctx.mode,
			passed: false,
			costUsd: 0,
			paidCalls: 0,
			error: caught instanceof Error ? caught.message : String(caught)
		};
	}
}

function verifyReceipt(
	receipt: FactoryRunReceipt,
	mode: GateMode,
	budgetUsd: number
): string | undefined {
	if (receipt.status !== 'passed') {
		const failed = receipt.steps.find((step) => step.status === 'failed');
		return (
			failed?.error ?? `TestFactory (${mode}) failed at ${receipt.stoppedAt ?? 'unknown step'}`
		);
	}
	if (mode === 'mock' && receipt.paidCalls > 0) {
		return `Mock run recorded ${receipt.paidCalls} paid call(s).`;
	}
	if (mode === 'live' && receipt.costUsd > budgetUsd) {
		return `Live run cost $${receipt.costUsd.toFixed(4)} exceeded budget cap $${budgetUsd.toFixed(2)}.`;
	}
	return undefined;
}

function discoverAllFactories(root: string): string[] {
	const dir = join(root, 'designs', 'factories');
	if (!existsSync(dir)) return [];
	return readdirSync(dir, { withFileTypes: true })
		.filter((entry) => entry.isDirectory() && existsSync(join(dir, entry.name, 'factory.json')))
		.map((entry) => entry.name)
		.sort();
}

function parseModes(value: string | undefined): GateMode[] {
	if (!value || value === 'both') return ['mock', 'live'];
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
	const factories = values.all
		? discoverAllFactories(root)
		: values.factory?.length
			? [...new Set(values.factory)].sort()
			: factoriesFromGitDiff(root, values.base ?? 'origin/main', values.head ?? 'HEAD');
	const summary = await runTestFactoryGate({
		root,
		factories,
		modes: parseModes(values.mode),
		maxModel: values['max-model'] ?? DEFAULT_TEST_FACTORY_MAX_MODEL,
		budgetUsd: parseBudget(values['budget-usd'])
	});
	if (values.json) console.log(JSON.stringify(summary, null, 2));
	else printSummary(summary);
	return summary.passed ? 0 : 1;
}

function printSummary(summary: TestFactoryGateSummary): void {
	for (const r of summary.results) {
		const status = r.passed ? 'PASS' : 'FAIL';
		const detail = r.error ? ` — ${r.error}` : '';
		console.log(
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
