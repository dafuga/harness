// @harness-uid u_sbz3zzk4fx
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { isContainerizedLinuxCheck } from './e2eContainerPlan';
import { codePartAffinityKey } from './checkPrimaryHostCapacity';
import { HostLeaseTracker, selectCheckHost, selectWebHost } from './checkPrimaryHostLeases';
import type { TrackerPlacement } from '../../src/utils/projects-sessions/trackerMachine.types';
import type { CheckPlan } from './sharedCheck.types';
import { preferredUnitWorkers } from './checkUnitWorkers';
import { checkGit } from './checkGit';
import type { FactoryRunReceipt } from '../../src/commands/development-tooling/factory-command/factoryRun.types';
import type { GateMode, TestFactoryPlanOptions } from './checkTestFactory.types';
import type { CandidateTree, SharedCheck } from './sharedCheck.types';

const offers = new HostLeaseTracker();
export function testFactoryPlacement(plan: CheckPlan, local: string, placement?: TrackerPlacement) {
	const partKey = codePartAffinityKey({
		...plan,
		checks: plan.checks.map((check) => {
			const suite = check.e2eContainer?.suite;
			if (!suite) return check;
			const id =
				suite === 'reports-web'
					? 'packages/reports'
					: suite === 'hub-web'
						? 'packages/hub'
						: 'e2e:container:' + suite;
			return { ...check, id };
		})
	});
	if (!placement) return undefined;
	placement = { ...placement, ranked: placement.ranked.filter((row) => row.status === 'ok') };
	const browser = plan.checks.some((check) => check.browser);
	if (browser && plan.checks.some((check) => check.browser && !isContainerizedLinuxCheck(check)))
		return undefined;
	if (browser) {
		const kind = plan.checks.find((check) => check.browser)!.command[4];
		if (selectWebHost(partKey, placement, 'container', kind, offers.activeCounts()) !== 'dcnuc3')
			return undefined;
		return { partKey, hosts: ['dcnuc3'], placement, leases: offers };
	}
	const hosts = [local, 'dcnuc3'];
	const choice = selectCheckHost({
		partKey,
		hosts,
		placement,
		activeLeases: offers.activeCounts()
	});
	if (choice.host !== 'dcnuc3') return undefined;
	return { partKey, hosts, placement, leases: offers };
}

// Each isolated snapshot still acquires its own heavy lane and resource reservations.
export async function testFactorySlots(): Promise<number> {
	if (process.env.GITHUB_ACTIONS === 'true' || process.env.HARNESS_RESOURCE_LEASE) return 1;
	const { ResourceQueueService } =
		await import('../../src/services/execution-runtimes/ResourceQueueService');
	const resources = new ResourceQueueService();
	try {
		return await preferredUnitWorkers(resources, process.env, 3);
	} catch {
		return 1;
	} finally {
		resources.close();
	}
}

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

const FACTORY_PATH_PATTERNS = [
	/^designs\/factories\/([^/]+)\//,
	/^output\/built-factories\/([^/]+)\//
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
	const changed = checkGit(root, ['diff', '--name-only', '--no-renames', base, head])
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
	const configured = configuredTestFactoryModel();
	const includeLive = options.includeLive ?? Boolean(configured);
	const maxModel = options.maxModel ?? configured ?? DEFAULT_TEST_FACTORY_MAX_MODEL;
	const budgetUsd = options.budgetUsd ?? DEFAULT_TEST_FACTORY_BUDGET_USD;
	return changedFactories(changedPaths, headPaths).flatMap((name) => {
		const checks: SharedCheck[] = [
			{
				id: `test-factory:${name}:mock`,
				command: ['bun', 'src/index.ts', 'test', 'gate', '--factory', name, '--mode', 'mock']
			}
		];
		if (includeLive) {
			checks.push({
				id: `test-factory:${name}:live`,
				command: [
					'bun',
					'src/index.ts',
					'test',
					'gate',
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
	const changed = checkGit(repo, [
		'diff',
		'--name-only',
		'--no-renames',
		parent,
		commit,
		'--',
		'designs/factories/',
		'output/built-factories/'
	])
		.split('\n')
		.filter(Boolean);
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
	for (const pattern of FACTORY_PATH_PATTERNS) {
		const match = pattern.exec(path);
		if (match?.[1]) return match[1];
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
