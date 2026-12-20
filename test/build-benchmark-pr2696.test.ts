import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import {
	matchesHistoryModuleId,
	matchesHistoryPageId,
	pageHistoryDirectory
} from '../src/commands/development-tooling/factory-command/buildBenchmarkHistory';
import { e2eHistoryRowV1Schema } from '../src/commands/development-tooling/factory-command/buildBenchmarkSchema';
import { runUiBenchmark } from '../src/commands/development-tooling/factory-command/factoryRunUiBenchmark';
import { FULL_MOD, FULL_PAGE, historyRow } from './support/buildBenchmarkFixtures';
import { createTempDirectory, withTempRepo } from './support/temporary';

const dirs: string[] = [];
afterEach(() => {
	for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const temp = async (p: string) => {
	const d = await createTempDirectory(p);
	dirs.push(d);
	return d;
};

function commitFile(root: string, git: (...args: string[]) => string, name: string, text: string) {
	writeFileSync(join(root, name), text);
	git('add', name);
	git('commit', '-qm', name);
	return git('rev-parse', 'HEAD');
}

function writeSuiteConfig(root: string) {
	const suites = {
		'hub-web': {
			runtime: 'container',
			command: ['bun', 'run', '--cwd', 'packages/hub', 'test:e2e']
		}
	};
	writeFileSync(join(root, 'harness.tester.json'), JSON.stringify({ version: 1, suites }));
}

const pr2696Row = (commit: string, pageId: string, over: Record<string, unknown> = {}) => {
	const { callMs: _c, ...fields } = over;
	void _c;
	return historyRow({
		commit,
		pageId,
		calls: [{ kind: 'api', name: 'api/projects/:id/plans', durationMs: 18 }],
		...fields
	});
};

const rawPr2696Row = (commit: string, pageId: string) => {
	const { loadMs: _l, renderMs: _r, bundleBytes: _b, ...rest } = pr2696Row(commit, pageId);
	return (void [_l, _r, _b], rest);
};

test('parses actual PR #2696 pageId/call formats and matches page & module IDs without cross-app leaks', () => {
	expect(pageHistoryDirectory('/tmp/u')).toBe('/tmp/u/.local/state/harness/page-speed');
	const parsed = e2eHistoryRowV1Schema.parse(rawPr2696Row('a'.repeat(40), 'hub/projects/:id'));
	expect(parsed.pageId).toBe('hub/projects/:id');
	expect(
		e2eHistoryRowV1Schema.parse({
			...rawPr2696Row('a'.repeat(40), 'hub/home'),
			calls: [{ kind: 'api', name: ':id/:id', durationMs: 9 }]
		}).calls[0].name
	).toBe(':id/:id');
	expect(matchesHistoryPageId('hub/home', 'HomePage', 'hub-web')).toBe(true);
	expect(matchesHistoryPageId('reports/home', 'HomePage', 'hub-web')).toBe(false);
	expect(
		matchesHistoryModuleId('hub/modules/shared-pill', { targetId: 'SharedPill' }, 'hub-web')
	).toBe(true);
	expect(
		matchesHistoryModuleId('reports/modules/shared-pill', { targetId: 'SharedPill' }, 'hub-web')
	).toBe(false);
});

const homePagePlan = {
	schemaVersion: 1,
	name: 'HomePage',
	parts: ['Header', 'SharedPill'],
	sections: [{ id: 'Header', path: 'packages/hub/src/Header.svelte' }],
	shared: [{ name: 'SharedPill', path: 'packages/reports/src/SharedPill.svelte' }]
};

const writeJsonl = (file: string, rows: unknown[]) =>
	writeFileSync(file, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');

test('checks out generated waveCommit cleanly and reads real PR #2696 page-speed JSONL through the same engine', () =>
	withTempRepo(async ({ root, git }) => {
		writeSuiteConfig(root);
		const cfg = readFileSync(join(root, 'harness.tester.json'), 'utf8');
		const planCommit = commitFile(root, git, 'harness.tester.json', cfg);
		const waveCommit = commitFile(root, git, 'src.txt', 'generated-wave');
		git('checkout', '-q', planCommit);
		writeFileSync(join(root, 'dirty.txt'), 'dirty');
		const historyDir = await temp('pr2696-hist-');
		const out = await temp('pr2696-out-');
		writeJsonl(join(historyDir, '2026-12-20T15-00-00-000Z-stale.jsonl'), [
			pr2696Row(planCommit, 'hub/home')
		]);
		const seen = { cwd: '', head: '', envKeys: [] as string[] };
		const req = {
			pageId: 'HomePage',
			kind: 'page',
			planCommit,
			approvedPlan: homePagePlan,
			'landed-parts': { waveCommit }
		};
		const res = await runUiBenchmark(root, req, out, {
			historyDir,
			execCli: async ({ cwd, env }) => {
				seen.cwd = cwd;
				seen.head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' }).trim();
				seen.envKeys = Object.keys(env).sort();
				writeJsonl(join(historyDir, '2026-12-20T15-01-00-000Z-run-wave.jsonl'), [
					pr2696Row(waveCommit, 'hub/home', FULL_PAGE),
					pr2696Row(waveCommit, 'hub/modules/header', FULL_MOD),
					pr2696Row(waveCommit, 'hub/modules/shared-pill', FULL_MOD),
					pr2696Row(planCommit, 'hub/home', { lcpMs: 99999 })
				]);
			}
		});
		expect([seen.cwd !== root, seen.head, existsSync(seen.cwd), seen.envKeys]).toEqual([
			true,
			waveCommit,
			false,
			['HOME', 'PATH']
		]);
		expect(res.passed).toBe(true);
		const inv = JSON.parse(readFileSync(join(out, 'benchmark-invocation.json'), 'utf8'));
		expect(inv).toMatchObject({
			runner: 'test-factory',
			isolated: true,
			commit: waveCommit,
			revisionVerified: true,
			historyFiles: ['2026-12-20T15-01-00-000Z-run-wave.jsonl'],
			status: 'passed'
		});
	}));

test('fails closed on raw PR #2696 rows missing loadMs/renderMs/bundleBytes or missing module rows', () =>
	withTempRepo(async ({ root, git }) => {
		writeSuiteConfig(root);
		const planCommit = commitFile(
			root,
			git,
			'harness.tester.json',
			readFileSync(join(root, 'harness.tester.json'), 'utf8')
		);
		const waveCommit = commitFile(root, git, 'wave.txt', 'v2');
		const historyDir = await temp('pr2696-miss-');
		const out = await temp('pr2696-miss-out-');
		const req = {
			pageId: 'HomePage',
			kind: 'page',
			planCommit,
			expectedModules: ['Header', 'Footer'],
			'landed-parts': { waveCommit }
		};
		await expect(
			runUiBenchmark(root, req, out, {
				historyDir,
				execCli: async () => {
					const rows = [
						rawPr2696Row(waveCommit, 'hub/home'),
						pr2696Row(waveCommit, 'hub/modules/header', FULL_MOD)
					];
					writeFileSync(
						join(historyDir, '2026-12-20T15-02-00-000Z-partial.jsonl'),
						rows.map((r) => JSON.stringify(r)).join('\n') + '\n'
					);
				}
			})
		).rejects.toThrow(/page:HomePage loadMs missing.*module:Footer.*missing/);
		const saved = JSON.parse(readFileSync(join(out, 'benchmark-result.json'), 'utf8'));
		expect([
			saved.page.metrics.loadMs,
			saved.page.metrics.renderMs,
			saved.page.metrics.bundleBytes
		]).toEqual([null, null, null]);
		expect(saved.page.metrics.ttfbMs).toBe(120);
		expect(saved.modules.find((m: { targetId: string }) => m.targetId === 'Header')?.passed).toBe(
			true
		);
		const real = join(historyDir, '2026-12-20T15-02-00-000Z-partial.jsonl');
		await expect(
			runUiBenchmark(root, req, out, {
				historyDir,
				execCli: async () => {
					symlinkSync(real, join(historyDir, '2026-12-20T15-03-00-000Z-sym.jsonl'));
				}
			})
		).rejects.toThrow(/symlinked/);
	}));

test('rejects missing generated build revision before running TestFactory', () =>
	withTempRepo(async ({ root, git }) => {
		writeSuiteConfig(root);
		const planCommit = commitFile(
			root,
			git,
			'harness.tester.json',
			readFileSync(join(root, 'harness.tester.json'), 'utf8')
		);
		const missingWave = 'f'.repeat(40);
		const historyDir = await temp('pr2696-nomiss-');
		const out = await temp('pr2696-nomiss-out-');
		let ran = false;
		await expect(
			runUiBenchmark(
				root,
				{
					pageId: 'HomePage',
					kind: 'page',
					planCommit,
					'landed-parts': { waveCommit: missingWave }
				},
				out,
				{
					historyDir,
					execCli: async () => {
						ran = true;
					}
				}
			)
		).rejects.toMatchObject({ code: 'INVALID_BUILD_REQUEST' });
		expect(ran).toBe(false);
	}));
