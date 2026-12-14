// @harness-uid u_sbz3zzk4fx
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { checkGit } from './checkGit';
import type { FactoryRunReceipt } from '../../src/commands/development-tooling/factory-command/factoryRun.types';
import type { GateMode, TestFactoryPlanOptions } from './checkTestFactory.types';
import type { CandidateTree, SharedCheck } from './sharedCheck.types';

export const DEFAULT_TEST_FACTORY_MAX_MODEL = 'muse-ember-1.1';
export const DEFAULT_TEST_FACTORY_BUDGET_USD = 0.25;

export function configuredTestFactoryModel(env = process.env): string | undefined {
	if (env.GITHUB_ACTIONS === 'true') return undefined;
	return (
		env.HARNESS_TEST_FACTORY_MODEL ||
		(existsSync(join(homedir(), '.config/muse/meta-api-key'))
			? DEFAULT_TEST_FACTORY_MAX_MODEL
			: undefined)
	);
}

const FACTORY_DIRECTORIES = [
	'designs/factories/',
	'output/build-plans/factories/',
	'output/built-factories/'
] as const;

/** Extract unique sorted factory names touched by paths whose factory still exists at head. */
export function changedFactories(
	changedPaths: readonly string[],
	headPaths: ReadonlySet<string>
): string[] {
	const names = new Set<string>();
	for (const path of changedPaths) {
		const name = factoryNameFromPath(path);
		if (name && headPaths.has(`designs/factories/${name}/factory.json`)) names.add(name);
	}
	return [...names].sort();
}

/** Discover changed factories from git diff between base and head. */
export function factoriesFromGitDiff(root: string, base: string, head: string): string[] {
	const changed = changedFactoryPaths(root, base, head);
	return changed.length ? changedFactories(changed, treePaths(root, head)) : [];
}

function changedFactoryPaths(root: string, base: string, head: string): string[] {
	return checkGit(root, [
		'diff',
		'--name-only',
		'-z',
		'--no-renames',
		base,
		head,
		'--',
		...FACTORY_DIRECTORIES
	])
		.split('\0')
		.filter(Boolean);
}

function treePaths(root: string, commit: string): ReadonlySet<string> {
	return new Set(
		checkGit(root, ['ls-tree', '-rz', '--name-only', commit, '--', 'designs/factories/'])
			.split('\0')
			.filter(Boolean)
	);
}

export function factoryCheckId(name: string, mode: GateMode): string {
	return `test-factory:${name}:${mode}`;
}

export function isTestFactoryCheck(check: SharedCheck): boolean {
	return check.id.startsWith('test-factory:');
}

/** Build mock and (outside GitHub Actions) capped live Ember TestFactory checks for changed factories. */
export function testFactoryChecks(
	changedPaths: readonly string[],
	headPaths: ReadonlySet<string>,
	options: TestFactoryPlanOptions = {}
): SharedCheck[] {
	const configured = configuredTestFactoryModel();
	const includeLive = options.includeLive ?? Boolean(configured);
	const maxModel = options.maxModel ?? configured ?? DEFAULT_TEST_FACTORY_MAX_MODEL;
	const budgetUsd = options.budgetUsd ?? DEFAULT_TEST_FACTORY_BUDGET_USD;
	return changedFactories(changedPaths, headPaths).flatMap((name) => {
		const checks: SharedCheck[] = [
			{
				id: factoryCheckId(name, 'mock'),
				command: ['bun', 'scripts/check-test-factory.ts', '--factory', name, '--mode', 'mock']
			}
		];
		if (includeLive) {
			checks.push({
				id: factoryCheckId(name, 'live'),
				command: [
					'bun',
					'scripts/check-test-factory.ts',
					'--factory',
					name,
					'--mode',
					'live',
					'--max-model',
					maxModel,
					'--budget-usd',
					String(budgetUsd)
				]
			});
		}
		return checks;
	});
}

/** Build TestFactory checks for a shared-checks candidate commit against its base. */
export function candidateTestFactoryChecks(
	{ repo, base, commit }: CandidateTree,
	headPaths?: ReadonlySet<string>
): SharedCheck[] {
	const parent =
		base === commit ? checkGit(repo, ['show', '-s', '--format=%P', commit]).split(' ')[0] : base;
	if (!parent) return [];
	const changed = changedFactoryPaths(repo, parent, commit);
	return changed.length ? testFactoryChecks(changed, headPaths ?? treePaths(repo, commit)) : [];
}

/** Verify the real target factory.json exists and declares at least one step before running TestFactory. */
export function validateTargetFactoryFile(root: string, targetPath: string): string | undefined {
	const fullPath = join(root, targetPath);
	if (!existsSync(fullPath)) return `E_TARGET_NOT_FOUND: ${targetPath} does not exist.`;
	try {
		const parsed = JSON.parse(readFileSync(fullPath, 'utf8')) as Record<string, unknown>;
		if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
			return `E_INVALID_FACTORY_SPEC: ${targetPath} must be a JSON object.`;
		}
		if (!Array.isArray(parsed.steps) || parsed.steps.length === 0) {
			return `E_INVALID_FACTORY_SPEC: ${targetPath} must declare at least one step.`;
		}
		return undefined;
	} catch (error) {
		const detail = error instanceof Error ? error.message : String(error);
		return `E_INVALID_FACTORY_SPEC: ${targetPath} is not valid JSON (${detail}).`;
	}
}

function factoryNameFromPath(path: string): string | undefined {
	for (const directory of FACTORY_DIRECTORIES) {
		if (!path.startsWith(directory)) continue;
		const relative = path.slice(directory.length);
		const separator = relative.indexOf('/');
		if (separator > 0) return relative.slice(0, separator);
	}
	return undefined;
}

export function verifyTestFactoryReceipt(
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
