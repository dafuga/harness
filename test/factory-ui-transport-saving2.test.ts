import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	disposeUiPartStage,
	stageUiPartBundle
} from '../src/commands/development-tooling/factory-command/factoryRunUiPartTransportPlan';
import { executeUiPartTransport } from '../src/commands/development-tooling/factory-command/factoryRunUiPartTransportExecute';
import { uiPartTransportSha256 } from '../src/commands/development-tooling/factory-command/factoryRunUiPartTransport';
import type {
	UiPartTransportInput,
	UiPartTransportRunner
} from '../src/commands/development-tooling/factory-command/factoryRunUiPartTransport.types';
import { uiRuntimeCacheKey } from '../src/commands/development-tooling/factory-command/factoryRunUiRuntime';

function makeInput(planCommit: string): UiPartTransportInput {
	const part = 'ChiefOfStaffWidget';
	const target = 'packages/reports/src/built/components/ChiefOfStaffWidget.svelte';
	const svelte = `<section data-part="${part}"><h1>Chief</h1></section>\n`;
	const code = JSON.stringify({ files: [{ path: target, content: svelte }] });
	const planSha256 = uiPartTransportSha256('plan-saving2');
	const codeSha256 = uiPartTransportSha256(code);
	const row = {
		part,
		target,
		path: target,
		componentName: part,
		content: svelte,
		sharedDependencies: [],
		planSha256
	};
	return {
		part,
		target,
		planCommit,
		planSha256,
		'prepared-targets': [row],
		'judge-rows': [{ ...row, status: 'pending-review' }],
		'ui-part-code': code,
		'module-test-result': {
			ok: true,
			passed: true,
			codeSha256,
			paths: [target],
			parts: [part],
			planSha256
		}
	};
}

describe('Saving 2: skip push-plan-commit when present, strict exact-folder cleanup, and sha256 runtime cache', () => {
	it('skips push-plan-commit when remote already has planCommit and preserves all sibling files in fake HOME on cleanup', async () => {
		const fakeHome = mkdtempSync(join(tmpdir(), 'harness-saving2-home-'));
		const fakeRepo = join(fakeHome, 'projects', 'harness-test');
		mkdirSync(fakeRepo, { recursive: true });
		execFileSync('git', ['init', '-q'], { cwd: fakeRepo });
		execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: fakeRepo });
		execFileSync('git', ['config', 'user.name', 'Test'], { cwd: fakeRepo });
		writeFileSync(join(fakeRepo, 'README.md'), 'hi\n');
		execFileSync('git', ['add', 'README.md'], { cwd: fakeRepo });
		execFileSync('git', ['commit', '-qm', 'init'], { cwd: fakeRepo });
		const existingCommit = execFileSync('git', ['rev-parse', 'HEAD'], {
			cwd: fakeRepo,
			encoding: 'utf8'
		}).trim();

		// Plant sibling files in fake HOME that MUST survive cleanup
		const stageRoot = join(fakeHome, '.cache', 'harness-ui-part-transport');
		const siblingA = join(stageRoot, 'sibling-keep', 'secret.txt');
		const siblingB = join(stageRoot, 'part-deadbeef0000', 'keep.txt');
		const siblingOther = join(fakeHome, '.cache', 'other-tool', 'keep.txt');
		mkdirSync(join(stageRoot, 'sibling-keep'), { recursive: true });
		mkdirSync(join(stageRoot, 'part-deadbeef0000'), { recursive: true });
		mkdirSync(join(fakeHome, '.cache', 'other-tool'), { recursive: true });
		writeFileSync(siblingA, 'must-survive-a');
		writeFileSync(siblingB, 'must-survive-b');
		writeFileSync(siblingOther, 'must-survive-other');

		const input = makeInput(existingCommit);
		const staged = stageUiPartBundle(input, {
			localRepoRoot: process.cwd(),
			remoteRepoDir: 'projects/harness-test'
		});
		let pushCalls = 0;
		const executedSteps: string[] = [];

		const runner: UiPartTransportRunner = async (argv) => {
			// Verify every command stays under tracker host-work ssh remote-builder --
			expect(argv.slice(0, 5)).toEqual(['tracker', 'host-work', 'ssh', 'test-render-worker', '--']);
			expect(argv).not.toContain('--delete');
			expect(argv).not.toContain('--relative');
			const cmd = argv.at(-1)!;
			if (cmd.includes('HARNESS_PLAN_COMMIT_PRESENT')) {
				executedSteps.push('mkdir-remote');
				const stdout = execFileSync('sh', ['-c', cmd], {
					env: { ...process.env, HOME: fakeHome },
					encoding: 'utf8'
				});
				// Per-try ref must be pinned locally even when push-plan-commit is skipped
				const refs = execFileSync('git', ['show-ref'], { cwd: fakeRepo, encoding: 'utf8' });
				expect(refs).toContain('refs/harness/ui-plans/');
				return { exitCode: 0, stdout, stderr: '' };
			}
			if (argv.includes('push')) {
				pushCalls += 1;
				executedSteps.push('push-plan-commit');
				return { exitCode: 0, stdout: '', stderr: '' };
			}
			if (argv.includes('scp')) {
				executedSteps.push('push-bundle');
				return { exitCode: 0, stdout: '', stderr: '' };
			}
			if (cmd.includes('factoryRunUiPartRemote.ts')) {
				executedSteps.push('run-remote');
				const shotBytes = Buffer.from('fake-png');
				const shotSha = uiPartTransportSha256(shotBytes);
				const returnedDir = join(staged.stageDir, 'returned');
				mkdirSync(join(returnedDir, 'part-abc123'), { recursive: true });
				writeFileSync(join(returnedDir, 'part-abc123', '1440.png'), shotBytes);
				writeFileSync(
					join(returnedDir, 'result.json'),
					JSON.stringify({
						ok: true,
						passed: true,
						part: staged.manifest.part,
						target: staged.manifest.target,
						planSha256: staged.manifest.planSha256,
						codeSha256: staged.manifest.codeSha256,
						rowSha256: staged.manifest.rowSha256,
						screenshots: [{ path: 'part-abc123/1440.png', width: 1440, height: 900, sha256: shotSha }]
					})
				);
				return { exitCode: 0, stdout: '', stderr: '' };
			}
			if (argv.includes('rsync')) {
				executedSteps.push('fetch-result');
				return { exitCode: 0, stdout: '', stderr: '' };
			}
			if (cmd.includes('rm -rf --')) {
				executedSteps.push('cleanup-remote');
				const stdout = execFileSync('sh', ['-c', cmd], {
					env: { ...process.env, HOME: fakeHome },
					encoding: 'utf8'
				});
				return { exitCode: 0, stdout, stderr: '' };
			}
			return { exitCode: 0, stdout: '', stderr: '' };
		};

		try {
			const outcome = await executeUiPartTransport(staged.plan, runner, {
				env: { TRACKER_RUN_ID: '1' }
			});
			expect(outcome.proof.ok).toBe(true);
			// push-plan-commit was skipped because remote already had planCommit
			expect(pushCalls).toBe(0);
			expect(executedSteps).toEqual([
				'mkdir-remote',
				'push-bundle',
				'run-remote',
				'fetch-result',
				'cleanup-remote'
			]);
			const pushStep = outcome.steps.find((s) => s.id === 'push-plan-commit');
			expect(pushStep?.stdout).toContain('skipped: planCommit already present on remote');
			// All planted sibling files survived cleanup
			expect(readFileSync(siblingA, 'utf8')).toBe('must-survive-a');
			expect(readFileSync(siblingB, 'utf8')).toBe('must-survive-b');
			expect(readFileSync(siblingOther, 'utf8')).toBe('must-survive-other');
			// Only this try's stage folder was removed
			const relStage = staged.plan.steps[2].argv.at(-1)!.replace(/^test-render-worker:/, '').replace(/\/$/, '');
			expect(existsSync(join(fakeHome, relStage))).toBe(false);
		} finally {
			disposeUiPartStage(staged.stageDir);
			rmSync(fakeHome, { recursive: true, force: true });
		}
	});

	it('caches the Svelte runtime bundle by full key + sha256 and rebuilds on corruption', () => {
		const key = uiRuntimeCacheKey();
		expect(key).toMatch(/^[a-f0-9]{64}$/);
		const cacheRoot = mkdtempSync(join(tmpdir(), 'harness-runtime-cache-'));
		try {
			const script = `
				import { readFileSync, writeFileSync } from 'node:fs';
				import { join } from 'node:path';
				import { loadOrBuildUiRuntime } from './src/commands/development-tooling/factory-command/factoryRunUiRuntime';
				const root = ${JSON.stringify(cacheRoot)};
				const first = await loadOrBuildUiRuntime(root);
				const second = await loadOrBuildUiRuntime(root);
				const dataPath = join(root, first.key, 'bundle.json');
				const raw = readFileSync(dataPath, 'utf8');
				writeFileSync(dataPath, raw.slice(0, -5) + 'CORRUPT');
				const third = await loadOrBuildUiRuntime(root);
				const fourth = await loadOrBuildUiRuntime(root);
				console.log(JSON.stringify({
					key: first.key,
					firstHit: first.cacheHit,
					secondHit: second.cacheHit,
					thirdHitAfterCorrupt: third.cacheHit,
					fourthHitAfterRepair: fourth.cacheHit,
					fileCount: first.bundle.files.size
				}));
			`;
			const out = execFileSync('bun', ['-e', script], { cwd: process.cwd(), encoding: 'utf8' }).trim();
			const res = JSON.parse(out) as Record<string, unknown>;
			expect(String(res.key)).toMatch(/^[a-f0-9]{64}$/);
			expect(res.key).not.toBe(key); // Bun vs Node runtime version is part of the cache key
			expect(res.firstHit).toBe(false);
			expect(res.secondHit).toBe(true);
			expect(res.thirdHitAfterCorrupt).toBe(false);
			expect(res.fourthHitAfterRepair).toBe(true);
			expect(Number(res.fileCount)).toBeGreaterThan(0);
		} finally {
			rmSync(cacheRoot, { recursive: true, force: true });
		}
	});
});
