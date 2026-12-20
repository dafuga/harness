// @harness-uid u_sbz3zzk4fx
import {
	defaultVerifyConfig,
	verifyConfigFile,
	verifyConfigSchema
} from '../../src/core/verification-evidence/verifyTypes';
import { CommitTreeAdapter } from '../../src/adapters/git-source-history/CommitTreeAdapter';
import { SourceIndexService } from '../../src/services/development-tooling/source-index-service/SourceIndexService';
import { UnitRuntimeService } from '../../src/services/execution-runtimes/UnitRuntimeService';
import { ImpactService } from '../../src/services/reports-media/impact-service/ImpactService';
import type { ImpactReport } from '../../src/core/development-tooling/impactTypes';
import { loadSide, type RevisionSide } from '../../src/workflows/development-tooling/loadRevisions';
import {
	neededBuilds,
	scopedSetup
} from '../../src/workflows/verification-evidence/run-verify/verification-service/buildScope';
import {
	deferredLiteCheck,
	verifyPlan
} from '../../src/workflows/verification-evidence/run-verify/verification-service/verifyPlan';
import { parseE2eConfig } from '../../packages/e2e-gate/src';
import { configuredSuiteCheck } from './e2eContainerPlan';
import { planCheck } from '../run-checks';
import { scopeCheckImpact } from './checkImpactScope';
import { packageChecksFor, withoutCheckedPackages } from './checkPackages';
import { changedStaticFiles } from './checkStaticFiles';
import { candidateTestFactoryChecks } from './checkTestFactory';
import { rootUnitTimeoutMs } from './checkTimeouts';
import { unitTestCommand } from './checkUnitWorkers';
import { needsVisualScope, scopeVisualChecks } from './checkVisualSelection';
import type { CandidateTree, CheckPlan } from './sharedCheck.types';
const unitSmoke = 'test/resource-scripts.test.ts';
const broadBrowser = new Set([
	'test:e2e',
	'test:package',
	'check:reports-source',
	'check:desktop',
	'check:hub'
]);

export const installCheckDependencies = {
	id: 'setup:dependencies',
	command: ['bun', 'install', '--frozen-lockfile', '--network-concurrency', '1'],
	timeoutMs: 600_000
};

export const installCheckChromium = {
	id: 'setup:chromium',
	command: ['node', 'node_modules/@playwright/test/cli.js', 'install', 'chromium'],
	timeoutMs: 600_000
};

export async function checkPlan(candidate: CandidateTree, release: boolean): Promise<CheckPlan> {
	if (release) {
		const plan = broadPlan('release');
		plan.checks.unshift(...candidateTestFactoryChecks(candidate));
		return plan;
	}
	try {
		if (candidate.base === candidate.commit) return await smokePlan(candidate);
		return await focusedPlan(candidate);
	} catch (error) {
		const reason = error instanceof Error ? error.name : 'unknown error';
		return broadPlan(
			'unknown',
			`Could not resolve the dependency graph or check plan (${reason}).`
		);
	}
}

async function smokePlan(candidate: CandidateTree): Promise<CheckPlan> {
	const source = await CommitTreeAdapter.open(candidate.repo, candidate.commit);
	const smoke = (await source.list()).some(({ path }) => path === unitSmoke);
	return {
		mode: 'focused',
		importsChecked: true,
		checks: [
			...candidateTestFactoryChecks(candidate),
			smoke
				? {
						id: unitSmoke,
						command: ['bun', 'x', '--no-install', 'vitest', 'run', unitSmoke]
					}
				: {
						id: 'smoke:git',
						command: ['git', 'diff', '--check', candidate.base, 'HEAD']
					}
		]
	};
}

function broadPlan(mode: 'release' | 'unknown', reason?: string): CheckPlan {
	const legacy = planCheck([]);
	return {
		mode,
		reason,
		checks: legacy.steps.map((id) => ({
			id,
			command: id === 'test:unit' ? unitTestCommand : ['bun', ...legacy.command(id)],
			browser: broadBrowser.has(id),
			timeoutMs: id === 'test:unit' ? rootUnitTimeoutMs : 3_600_000
		}))
	};
}

async function checkImpact(candidate: CandidateTree) {
	const { repo, base: baseId, commit } = candidate;
	const indexer = new SourceIndexService();
	const base = await loadSide(repo, await CommitTreeAdapter.open(repo, baseId), indexer);
	const head = await loadSide(repo, await CommitTreeAdapter.open(repo, commit), indexer);
	// Compare the whole snapshots so removing a module also checks its unchanged importers.
	const baseline = new Set(unresolvedImports(base));
	const missing = unresolvedImports(head).filter((reference) => !baseline.has(reference));
	if (missing.length) {
		return {
			invalid: {
				mode: 'invalid' as const,
				checks: [],
				reason: `Unresolved imports: ${missing.join(', ')}`
			}
		};
	}
	const runtime = new UnitRuntimeService(repo).kernel('module');
	const service = new ImpactService(runtime);
	const scoped = scopeCheckImpact(withoutCheckedPackages(base), withoutCheckedPackages(head));
	try {
		const impact = await service.compute(scoped.base, scoped.head);
		const affected = new Set(impact.scenarios.affected);
		const scenarios = head.scenarios.filter((scenario) => affected.has(scenario.id));
		const selectedTests = new Set(impact.tests.selected);
		if (impact.expanded || !needsVisualScope(impact, scenarios))
			return { impact, head, scenarios, selectedTests };
		const known = await service.compute(
			{ ...scoped.base, graph: { ...scoped.base.graph, uncertain: [] } },
			{ ...scoped.head, graph: { ...scoped.head.graph, uncertain: [] } }
		);
		return {
			impact,
			head,
			scenarios: scopeVisualChecks(scenarios, selectedTests, known),
			selectedTests
		};
	} finally {
		runtime.close();
	}
}

async function focusedPlan(candidate: CandidateTree): Promise<CheckPlan> {
	const analyzed = await checkImpact(candidate);
	if ('invalid' in analyzed && analyzed.invalid) return analyzed.invalid;
	const { impact, head, scenarios, selectedTests } = analyzed;
	if (impact.expanded) {
		return broadPlan('unknown', expansionReason(impact));
	}
	return selectedPlan(candidate, head, impact, scenarios, selectedTests);
}

function unresolvedImports(side: RevisionSide): string[] {
	// Endpoint and resource URLs can be satisfied outside the source tree.
	return [...side.index.files.values()].flatMap(({ path, references }) =>
		references.flatMap(({ via, uncertain }) =>
			via !== 'http' && via !== 'url' && uncertain?.reason === 'unresolved-import'
				? [`${path} → ${uncertain.detail}`]
				: []
		)
	);
}

function expansionReason(impact: ImpactReport): string {
	const causes = impact.uncertain.filter(
		({ reason }) => reason !== 'unresolved-import' && reason !== 'non-literal-import'
	);
	return (
		causes
			.slice(0, 3)
			.map(({ reason, node }) => `${reason}: ${node}`)
			.join(', ') || 'Dependency graph widened test selection.'
	);
}

async function selectedPlan(
	candidate: CandidateTree,
	head: RevisionSide,
	impact: ImpactReport,
	scenarios: RevisionSide['scenarios'],
	selectedTests: Set<string>
): Promise<CheckPlan> {
	const config = head.entries.some(({ path }) => path === verifyConfigFile)
		? verifyConfigSchema.parse(JSON.parse(await head.tree!.read(verifyConfigFile)))
		: defaultVerifyConfig;
	const smoke = head.entries.some(({ path }) => path === unitSmoke);
	if (smoke) selectedTests.add(unitSmoke);
	const planned = verifyPlan({
		selectedTests: [...selectedTests],
		scenarios,
		config,
		unitsConfig: head.config
	});
	const changedPaths = impact.changed
		.filter(({ status }) => status !== 'removed')
		.map(({ path }) => path);
	const headPaths = new Set(head.entries.map(({ path }) => path));
	const suites = headPaths.has('harness.tester.json')
		? parseE2eConfig(JSON.parse(await head.tree!.read('harness.tester.json')))
		: undefined;
	return {
		mode: 'focused',
		importsChecked: true,
		setup: checkSetup(scopedSetup(config.setup, neededBuilds(scenarios))),
		checks: [
			...(smoke
				? []
				: [
						{
							id: 'smoke:git',
							command: ['git', 'diff', '--check', candidate.base, 'HEAD']
						}
					]),
			...packageChecksFor(impact.changed.map(({ path }) => path)),
			...changedStaticFiles(changedPaths, head.config),
			...candidateTestFactoryChecks(candidate, headPaths),
			...planned.map(
				(check) =>
					(suites && configuredSuiteCheck(suites, check.cwd ?? '.', check.command)) || {
						id: check.id,
						cwd: check.cwd,
						command: ['/bin/sh', '-c', check.command],
						timeoutMs: check.timeoutMs,
						browser: deferredLiteCheck(check)
					}
			)
		]
	};
}

function checkSetup(steps: typeof defaultVerifyConfig.setup) {
	return steps.flatMap(({ command, timeoutMs, fullOnly }, index) => {
		if (/^bun install\b/.test(command)) return [];
		return [
			{ id: `setup:${index}`, command: ['/bin/sh', '-c', command], timeoutMs, browser: fullOnly }
		];
	});
}
