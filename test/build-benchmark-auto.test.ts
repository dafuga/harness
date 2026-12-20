import { readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { evaluateBuildBenchmark as evaluate } from '../src/commands/development-tooling/factory-command/buildBenchmark';
import {
	buildMeasurementRequest,
	discoverManifestModules,
	resolveGeneratedBuildCommit,
	resolveIsolatedContainerSuite
} from '../src/commands/development-tooling/factory-command/buildBenchmarkRunner';
import { runUiBenchmark } from '../src/commands/development-tooling/factory-command/factoryRunUiBenchmark';
import {
	approvedPagePlan,
	FULL_MOD,
	FULL_PAGE,
	fullTelemetry,
	OTHER_SHA,
	PLAN_SHA,
	WAVE_SHA
} from './support/buildBenchmarkFixtures';
import { createTempDirectory } from './support/temporary';

const dirs: string[] = [];
afterEach(() => {
	for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const temp = async (p: string) => {
	const d = await createTempDirectory(p);
	dirs.push(d);
	return d;
};

test('discovers every manifest module, prefers container suites, and rejects planCommit', async () => {
	const root = await temp('bench-disc-');
	const suites = {
		'desktop-electron': { runtime: 'macos-vm', command: ['bun', 'run', 'e2e'] },
		'hub-web': {
			runtime: 'container',
			command: ['bun', 'run', '--cwd', 'packages/hub', 'test:e2e']
		}
	};
	writeFileSync(join(root, 'harness.tester.json'), JSON.stringify({ version: 1, suites }));
	const prepared = [{ part: 'Header', path: 'packages/hub/src/Header.svelte' }];
	const modules = discoverManifestModules(root, {
		approvedPlan: approvedPagePlan,
		'prepared-targets': prepared
	});
	expect(modules.map((m) => m.targetId)).toEqual(['Header', 'List', 'SharedPill']);
	const suite = resolveIsolatedContainerSuite(root, {
		pageId: 'ProjectsPage',
		approvedPlan: approvedPagePlan
	});
	expect(suite).toBe('hub-web');
	expect(() => resolveIsolatedContainerSuite(root, { suite: 'desktop-electron' })).toThrow();
	expect(() => resolveGeneratedBuildCommit({ planCommit: PLAN_SHA, commit: PLAN_SHA })).toThrow(
		/not planCommit/
	);
	const landed = { waveCommit: WAVE_SHA };
	expect(resolveGeneratedBuildCommit({ planCommit: PLAN_SHA, 'landed-parts': landed })).toBe(
		WAVE_SHA
	);
	const built = buildMeasurementRequest(
		root,
		{ pageId: 'ProjectsPage', kind: 'page' },
		WAVE_SHA,
		modules
	);
	expect(built.modules).toHaveLength(3);
});

test('auto-invokes isolated TestFactory against generated build revision with omitted budgets', async () => {
	const root = await temp('bench-auto-');
	const out = await temp('bench-auto-out-');
	const suites = {
		'hub-web': {
			runtime: 'container',
			command: ['bun', 'run', '--cwd', 'packages/hub', 'test:e2e']
		}
	};
	writeFileSync(join(root, 'harness.tester.json'), JSON.stringify({ version: 1, suites }));
	let seen: unknown;
	const req = {
		pageId: 'ProjectsPage',
		kind: 'page',
		planCommit: PLAN_SHA,
		approvedPlan: approvedPagePlan,
		'landed-parts': { waveCommit: WAVE_SHA, parts: ['Header'] }
	};
	const res = await runUiBenchmark(root, req, out, {
		measure: async (r) => ((seen = r), fullTelemetry(r))
	});
	expect(res.passed).toBe(true);
	expect(seen).toMatchObject({
		version: 1,
		kind: 'page',
		pageId: 'ProjectsPage',
		commit: WAVE_SHA,
		isolated: true,
		suite: 'hub-web'
	});
	expect(JSON.parse(readFileSync(join(out, 'benchmark-request.json'), 'utf8'))).toMatchObject({
		commit: WAVE_SHA,
		isolated: true
	});
	expect(JSON.parse(readFileSync(join(out, 'benchmark-invocation.json'), 'utf8'))).toMatchObject({
		runner: 'test-factory',
		isolated: true,
		status: 'passed',
		commit: WAVE_SHA
	});
});

test('fails closed on omitted budget breach and missing manifest module', async () => {
	const root = await temp('bench-neg-');
	const out = await temp('bench-neg-out-');
	const manifestPath = join(root, 'manifest.json');
	const manifest = {
		parts: ['Header', 'Footer'],
		sections: [
			{ id: 'Header', path: 'src/Header.svelte' },
			{ id: 'Footer', path: 'src/Footer.svelte' }
		]
	};
	writeFileSync(manifestPath, JSON.stringify(manifest));
	const def = evaluate({
		runId: 'def',
		commit: WAVE_SHA,
		pageId: 'P',
		pageMetrics: { ...FULL_PAGE, lcpMs: 9999 },
		modules: [],
		budgets: { schemaVersion: 1 }
	});
	expect(def.passed).toBe(false);
	const base = {
		pageId: 'P',
		planCommit: PLAN_SHA,
		'landed-parts': { waveCommit: WAVE_SHA },
		manifestPath
	};
	await expect(
		runUiBenchmark(root, base, out, {
			measure: async (r) => ({
				...fullTelemetry(r),
				modules: [{ targetId: 'Header', metrics: FULL_MOD }]
			})
		})
	).rejects.toThrow(/module:Footer.*missing/);
	await expect(
		runUiBenchmark(root, base, out, {
			measure: async (r) => ({
				...fullTelemetry(r),
				pageMetrics: { ...FULL_PAGE, lcpMs: 4000 }
			})
		})
	).rejects.toThrow(/page:P lcpMs 4000 > 2500/);
});

test('rejects planCommit, wrong commit, unisolated telemetry, and symlinked/escaping manifest', async () => {
	const root = await temp('bench-sec-');
	const out = await temp('bench-sec-out-');
	const manifestPath = join(root, 'manifest.json');
	writeFileSync(manifestPath, JSON.stringify({ parts: ['Header'] }));
	const base = {
		pageId: 'P',
		planCommit: PLAN_SHA,
		'landed-parts': { waveCommit: WAVE_SHA },
		manifestPath
	};
	const planReq = { pageId: 'P', planCommit: PLAN_SHA, commit: PLAN_SHA, manifestPath };
	const never = async () => {
		throw new Error('must not execute');
	};
	await expect(runUiBenchmark(root, planReq, out, { measure: never })).rejects.toMatchObject({
		code: 'INVALID_BUILD_REQUEST'
	});
	await expect(
		runUiBenchmark(root, base, out, {
			measure: async (r) => ({ ...fullTelemetry(r), commit: OTHER_SHA })
		})
	).rejects.toMatchObject({ code: 'INVALID_BUILD_REQUEST' });
	await expect(
		runUiBenchmark(root, base, out, {
			measure: async (r) => ({ ...fullTelemetry(r), isolated: false })
		})
	).rejects.toThrow();
	const symManifest = join(root, 'sym-manifest.json');
	symlinkSync(manifestPath, symManifest);
	expect(() => discoverManifestModules(root, { manifestPath: symManifest })).toThrow(/symlinked/);
	expect(() => discoverManifestModules(root, { manifestPath: '../outside.json' })).toThrow(
		/escapes/
	);
});
