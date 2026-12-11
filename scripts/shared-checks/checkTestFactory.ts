// @harness-uid u_sbz3zzk4fx
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkGit } from './checkGit';
import type { TestFactoryPlanOptions } from './checkTestFactory.types';
import type { SharedCheck } from './sharedCheck.types';

export const DEFAULT_TEST_FACTORY_MAX_MODEL = 'muse-ember-1.1';
export const DEFAULT_TEST_FACTORY_BUDGET_USD = 0.25;

const FACTORY_PATH_PATTERNS = [
	/^designs\/factories\/([^/]+)\//,
	/^output\/built-factories\/([^/]+)\//
] as const;

const TEST_FACTORY_PLAN = 'designs/factories/TestFactory/factory.json';
const TEST_FACTORY_STEPS_PREFIX = 'output/built-factories/TestFactory/steps/';

/** Extract unique sorted factory names touched by added or modified paths that still exist at head. */
export function changedFactories(
	changedPaths: readonly string[],
	headPaths: ReadonlySet<string>
): string[] {
	if (!hasBuiltTestFactory(headPaths)) return [];
	const names = new Set<string>();
	for (const path of changedPaths) {
		const name = factoryNameFromPath(path);
		if (name && headPaths.has(`designs/factories/${name}/factory.json`)) names.add(name);
	}
	return [...names].sort();
}

/** Discover changed factories from git diff between base and head. */
export function factoriesFromGitDiff(root: string, base: string, head: string): string[] {
	const changed = checkGit(root, ['diff', '--name-only', '--diff-filter=ACMR', base, head])
		.split('\n')
		.filter(Boolean);
	return changedFactories(changed, treePaths(root, head));
}

function treePaths(root: string, commit: string): ReadonlySet<string> {
	return new Set(
		checkGit(root, ['ls-tree', '-r', '--name-only', commit]).split('\n').filter(Boolean)
	);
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
	const includeLive = options.includeLive ?? process.env.GITHUB_ACTIONS !== 'true';
	const maxModel = options.maxModel ?? DEFAULT_TEST_FACTORY_MAX_MODEL;
	const budgetUsd = options.budgetUsd ?? DEFAULT_TEST_FACTORY_BUDGET_USD;
	return changedFactories(changedPaths, headPaths).flatMap((name) => {
		const checks: SharedCheck[] = [
			{
				id: `test-factory:${name}:mock`,
				command: ['bun', 'scripts/check-test-factory.ts', '--factory', name, '--mode', 'mock']
			}
		];
		if (includeLive) {
			checks.push({
				id: `test-factory:${name}:live`,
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
	repo: string,
	base: string,
	commit: string,
	headPaths?: ReadonlySet<string>
): SharedCheck[] {
	const changed = checkGit(repo, ['diff', '--name-only', '--diff-filter=ACMR', base, commit])
		.split('\n')
		.filter(Boolean);
	return testFactoryChecks(changed, headPaths ?? treePaths(repo, commit));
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
	for (const pattern of FACTORY_PATH_PATTERNS) {
		const match = pattern.exec(path);
		if (match?.[1]) return match[1];
	}
	return undefined;
}

function hasBuiltTestFactory(headPaths: ReadonlySet<string>): boolean {
	if (!headPaths.has(TEST_FACTORY_PLAN)) return false;
	for (const path of headPaths) {
		if (path.startsWith(TEST_FACTORY_STEPS_PREFIX)) return true;
	}
	return false;
}
