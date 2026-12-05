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
import { treeChanges } from '../../src/services/reports-media/impact-service/treeChanges';
import type { ImpactReport, ImpactSide } from '../../src/core/development-tooling/impactTypes';
import { classifyPath } from '../../src/utils/accounts-access/classify-path/classifyPath';
import { graphTests } from '../../src/utils/reports-media/impactReport';
import { loadSide, type RevisionSide } from '../../src/workflows/development-tooling/loadRevisions';
import {
	neededBuilds,
	scopedSetup
} from '../../src/workflows/verification-evidence/run-verify/verification-service/buildScope';
import {
	deferredLiteCheck,
	verifyPlan
} from '../../src/workflows/verification-evidence/run-verify/verification-service/verifyPlan';
import { planCheck } from '../run-checks';
import { iosPlan } from './checkIosSwift';
import { iosProject } from './checkIosProject';
import { treeChanges } from '../../src/services/reports-media/impact-service/treeChanges';
import { unitTestCommand } from './checkUnitWorkers';
import { changedStaticFiles } from './checkStaticFiles';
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

export async function checkPlan(
	candidate: CandidateTree,
	release: boolean,
	platform: NodeJS.Platform = process.platform
): Promise<CheckPlan> {
	if (release) return broadPlan('release');
	try {
		if (candidate.base === candidate.commit) return await smokePlan(candidate);
		return await focusedPlan(candidate, platform);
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
			timeoutMs: 3_600_000
		}))
	};
}

async function focusedPlan(
	candidate: CandidateTree,
	platform: NodeJS.Platform
): Promise<CheckPlan> {
	const { repo, base: baseId, commit } = candidate;
	const indexer = new SourceIndexService();
	const base = await loadSide(repo, await CommitTreeAdapter.open(repo, baseId), indexer);
	const head = await loadSide(repo, await CommitTreeAdapter.open(repo, commit), indexer);
	// Compare the whole snapshots so removing a module also checks its unchanged importers.
	const baseline = new Set(unresolvedImports(base));
	const missing = unresolvedImports(head).filter((reference) => !baseline.has(reference));
	if (missing.length) {
		return { mode: 'invalid', checks: [], reason: `Unresolved imports: ${missing.join(', ')}` };
	}
	const native = await nativePlan(base, head, platform);
	if (native && !native.mac) {
		return broadPlan('unknown', 'iPhone Swift can only be checked on macOS.');
	}
	const runtime = new UnitRuntimeService(repo).kernel('module');
	const [baseSide, headSide] = checkImpactSides(base, head);
	const impact = await new ImpactService(runtime)
		.compute(baseSide, headSide, native?.covers)
		.finally(() => runtime.close());
	if (impact.expanded) {
		return broadPlan('unknown', expansionReason(impact));
	}
	return selectedPlan(candidate, head, { impact, native });
}

async function nativePlan(base: RevisionSide, head: RevisionSide, platform: NodeJS.Platform) {
	const read = async (side: RevisionSide) =>
		side.entries.some(({ path }) => path === iosProject) ? side.tree!.read(iosProject) : '';
	return iosPlan(
		{
			changed: treeChanges(base.entries, head.entries).map(({ path }) => path),
			tree: head.entries.map(({ path }) => path),
			project: { before: await read(base), after: await read(head) }
		},
		platform
	);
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
	{ impact, native }: { impact: ImpactReport; native: ReturnType<typeof iosPlan> }
): Promise<CheckPlan> {
	const config = head.entries.some(({ path }) => path === verifyConfigFile)
		? verifyConfigSchema.parse(JSON.parse(await head.tree!.read(verifyConfigFile)))
		: defaultVerifyConfig;
	const affected = new Set(impact.scenarios.affected);
	const scenarios = head.scenarios.filter((scenario) => affected.has(scenario.id));
	const selectedTests = new Set(impact.tests.selected);
	const smoke = head.entries.some(({ path }) => path === unitSmoke);
	if (smoke) selectedTests.add(unitSmoke);
	// The Vault check runs these itself: they open no browser, so any Mac may run them.
	for (const path of native?.tests ?? []) selectedTests.delete(path);
	const planned = verifyPlan({
		selectedTests: [...selectedTests],
		scenarios,
		config,
		unitsConfig: head.config
	});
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
			...changedStaticFiles(
				impact.changed.filter(({ status }) => status !== 'removed').map(({ path }) => path),
				head.config
			),
			...planned.map((check) => ({
				id: check.id,
				cwd: check.cwd,
				command: ['/bin/sh', '-c', check.command],
				timeoutMs: check.timeoutMs,
				browser: deferredLiteCheck(check)
			})),
			...(native?.checks ?? [])
		]
	};
}

function checkImpactSides(base: ImpactSide, head: ImpactSide): [ImpactSide, ImpactSide] {
	const before = new Set(graphTests(base.graph));
	const after = new Set(graphTests(head.graph));
	const testOnly = treeChanges(base.entries, head.entries).every(({ path, status }) => {
		const { classification } = classifyPath(path, status === 'removed' ? base.config : head.config);
		return (
			classification === 'ignored' || (status === 'modified' && before.has(path) && after.has(path))
		);
	});
	if (!testOnly) return [base, head];
	// Existing test entry points select themselves and their known dependents in both graphs.
	return [
		{ ...base, graph: { ...base.graph, uncertain: [] } },
		{ ...head, graph: { ...head.graph, uncertain: [] } }
	];
}

function checkSetup(steps: typeof defaultVerifyConfig.setup) {
	return steps.flatMap(({ command, timeoutMs, fullOnly }, index) => {
		if (/^bun install\b/.test(command)) return [];
		return [
			{ id: `setup:${index}`, command: ['/bin/sh', '-c', command], timeoutMs, browser: fullOnly }
		];
	});
}
