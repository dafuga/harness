import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	disposeUiPartStage,
	stageUiPartBundle
} from '../src/commands/development-tooling/factory-command/factoryRunUiPartTransportPlan';
import {
	buildSingleSshSpec,
	executeUiPartSingleSshTransport,
	extractVerifiedOutTar,
	type SingleSshRunner
} from '../src/commands/development-tooling/factory-command/factoryRunUiPartSingleSsh';
import { uiPartTransportSha256 } from '../src/commands/development-tooling/factory-command/factoryRunUiPartTransport';
import type { UiPartTransportInput } from '../src/commands/development-tooling/factory-command/factoryRunUiPartTransport.types';

function makeInput(planCommit: string): UiPartTransportInput {
	const part = 'PageHeading';
	const target = 'packages/reports/src/built/components/PageHeading.svelte';
	const svelte = `<section data-part="${part}"><h1>Title</h1></section>\n`;
	const code = JSON.stringify({ files: [{ path: target, content: svelte }] });
	const planSha256 = uiPartTransportSha256('single-ssh-plan');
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

function setupFakeHome(remoteScriptBody: string) {
	const fakeHome = mkdtempSync(join(tmpdir(), 'harness-single-ssh-home-'));
	const fakeRepo = join(fakeHome, 'projects', 'harness-test');
	const runnerDir = join(fakeRepo, 'src', 'commands', 'development-tooling', 'factory-command');
	mkdirSync(runnerDir, { recursive: true });
	writeFileSync(join(runnerDir, 'factoryRunUiPartRemote.ts'), remoteScriptBody);
	execFileSync('git', ['init', '-q'], { cwd: fakeRepo });
	execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: fakeRepo });
	execFileSync('git', ['config', 'user.name', 'Test'], { cwd: fakeRepo });
	execFileSync('git', ['add', '.'], { cwd: fakeRepo });
	execFileSync('git', ['commit', '-qm', 'init'], { cwd: fakeRepo });
	const headCommit = execFileSync('git', ['rev-parse', 'HEAD'], {
		cwd: fakeRepo,
		encoding: 'utf8'
	}).trim();

	// Plant sibling files in fake HOME that MUST survive every cleanup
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
	return { fakeHome, fakeRepo, headCommit, siblingA, siblingB, siblingOther };
}

const OK_REMOTE_STUB = `
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2);
const stage = args[args.indexOf('--stage') + 1];
const manifest = JSON.parse(readFileSync(join(stage, 'manifest.json'), 'utf8'));
const shot = Buffer.from('fake-png-bytes');
const shotSha = createHash('sha256').update(shot).digest('hex');
mkdirSync(join(stage, 'out', 'part-abc123'), { recursive: true });
writeFileSync(join(stage, 'out', 'part-abc123', '1440.png'), shot);
writeFileSync(join(stage, 'out', 'result.json'), JSON.stringify({
  ok: true, passed: true,
  part: manifest.part, target: manifest.target,
  planSha256: manifest.planSha256, codeSha256: manifest.codeSha256, rowSha256: manifest.rowSha256,
  screenshots: [{ path: 'part-abc123/1440.png', width: 1440, height: 900, sha256: shotSha }]
}));
`;

const FAIL_REMOTE_STUB = `
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const args = process.argv.slice(2);
const stage = args[args.indexOf('--stage') + 1];
mkdirSync(join(stage, 'out', 'failed-states'), { recursive: true });
writeFileSync(join(stage, 'out', 'failed-states', 'fail.txt'), 'diagnostic');
process.stderr.write('UI part remote failed [stage=render]: Missing h1 on PageHeading\\n');
process.exit(1);
`;

describe('Single-SSH UI part transport (1 lease, stdin/stdout tar+sha256, exact-folder EXIT cleanup)', () => {
	it('runs in 1 SSH call against fake HOME, verifies tar sha256, cleans up own folder, and preserves siblings', async () => {
		const envHome = setupFakeHome(OK_REMOTE_STUB);
		const input = makeInput(envHome.headCommit);
		const staged = stageUiPartBundle(input, {
			localRepoRoot: process.cwd(),
			remoteRepoDir: 'projects/harness-test'
		});
		let calls = 0;
		const runner: SingleSshRunner = async (argv, stdin) => {
			calls += 1;
			expect(argv.slice(0, 5)).toEqual(['tracker', 'host-work', 'ssh', 'harbor-mbp-2', '--']);
			const cmd = argv.at(-1)!;
			const res = spawnSync('sh', ['-c', cmd], {
				input: stdin,
				env: { ...process.env, HOME: envHome.fakeHome },
				maxBuffer: 16 * 1024 * 1024
			});
			return {
				exitCode: res.status ?? 1,
				stdout: res.stdout ?? Buffer.alloc(0),
				stderr: (res.stderr ?? Buffer.alloc(0)).toString('utf8')
			};
		};
		try {
			const spec = buildSingleSshSpec(staged.plan, { commandCommit: envHome.headCommit });
			const out = await executeUiPartSingleSshTransport(staged.plan, runner, {
				commandCommit: envHome.headCommit,
				env: { TRACKER_RUN_ID: '1' }
			});
			expect(calls).toBe(1);
			expect(out.ok).toBe(true);
			expect(out.pushedPlan).toBe(false);
			expect(out.proof.part).toBe('PageHeading');
			// Own stage folder and per-try ref cleaned up
			expect(existsSync(join(envHome.fakeHome, spec.stage))).toBe(false);
			const refs = execFileSync('git', ['show-ref'], { cwd: envHome.fakeRepo, encoding: 'utf8' });
			expect(refs).not.toContain('refs/harness/ui-plans/');
			// All planted siblings survived
			expect(readFileSync(envHome.siblingA, 'utf8')).toBe('must-survive-a');
			expect(readFileSync(envHome.siblingB, 'utf8')).toBe('must-survive-b');
			expect(readFileSync(envHome.siblingOther, 'utf8')).toBe('must-survive-other');
		} finally {
			disposeUiPartStage(staged.stageDir);
			rmSync(envHome.fakeHome, { recursive: true, force: true });
		}
	});

	it('returns exact stderr error, retrieves failed-states, cleans up own folder, and preserves siblings on failure', async () => {
		const envHome = setupFakeHome(FAIL_REMOTE_STUB);
		const input = makeInput(envHome.headCommit);
		const staged = stageUiPartBundle(input, {
			localRepoRoot: process.cwd(),
			remoteRepoDir: 'projects/harness-test'
		});
		const runner: SingleSshRunner = async (argv, stdin) => {
			const res = spawnSync('sh', ['-c', argv.at(-1)!], {
				input: stdin,
				env: { ...process.env, HOME: envHome.fakeHome },
				maxBuffer: 16 * 1024 * 1024
			});
			return {
				exitCode: res.status ?? 1,
				stdout: res.stdout ?? Buffer.alloc(0),
				stderr: (res.stderr ?? Buffer.alloc(0)).toString('utf8')
			};
		};
		try {
			const spec = buildSingleSshSpec(staged.plan);
			await expect(
				executeUiPartSingleSshTransport(staged.plan, runner, { env: { TRACKER_RUN_ID: '1' } })
			).rejects.toMatchObject({
				code: 'UI_PART_TRANSPORT_FAILED',
				transportStep: 'run-remote',
				stderr: expect.stringContaining('Missing h1 on PageHeading')
			});
			expect(readFileSync(join(staged.stageDir, 'returned', 'failed-states', 'fail.txt'), 'utf8')).toBe(
				'diagnostic'
			);
			expect(existsSync(join(envHome.fakeHome, spec.stage))).toBe(false);
			expect(readFileSync(envHome.siblingA, 'utf8')).toBe('must-survive-a');
			expect(readFileSync(envHome.siblingB, 'utf8')).toBe('must-survive-b');
			expect(readFileSync(envHome.siblingOther, 'utf8')).toBe('must-survive-other');
		} finally {
			disposeUiPartStage(staged.stageDir);
			rmSync(envHome.fakeHome, { recursive: true, force: true });
		}
	});

	it('rejects truncated in.tar on remote and truncated out.tar on local before tar -xf', async () => {
		const envHome = setupFakeHome(OK_REMOTE_STUB);
		const input = makeInput(envHome.headCommit);
		const staged = stageUiPartBundle(input, {
			localRepoRoot: process.cwd(),
			remoteRepoDir: 'projects/harness-test'
		});
		const truncatedRunner: SingleSshRunner = async (argv, stdin) => {
			const res = spawnSync('sh', ['-c', argv.at(-1)!], {
				input: stdin.subarray(0, Math.max(1, stdin.byteLength - 64)),
				env: { ...process.env, HOME: envHome.fakeHome },
				maxBuffer: 16 * 1024 * 1024
			});
			return {
				exitCode: res.status ?? 1,
				stdout: res.stdout ?? Buffer.alloc(0),
				stderr: (res.stderr ?? Buffer.alloc(0)).toString('utf8')
			};
		};
		try {
			const spec = buildSingleSshSpec(staged.plan);
			await expect(
				executeUiPartSingleSshTransport(staged.plan, truncatedRunner, { env: { TRACKER_RUN_ID: '1' } })
			).rejects.toMatchObject({
				stderr: expect.stringContaining('in.tar truncated')
			});
			expect(existsSync(join(envHome.fakeHome, spec.stage))).toBe(false);
			expect(readFileSync(envHome.siblingA, 'utf8')).toBe('must-survive-a');

			const fakeOut = Buffer.from(`HARNESS_OUT_TAR bytes=100 sha256=${'a'.repeat(64)}\nshort`);
			expect(() => extractVerifiedOutTar(fakeOut, join(staged.stageDir, 'returned'))).toThrow(
				/Returned tar truncated: expected 100 bytes, got 5/
			);
		} finally {
			disposeUiPartStage(staged.stageDir);
			rmSync(envHome.fakeHome, { recursive: true, force: true });
		}
	});
});
