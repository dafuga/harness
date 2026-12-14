import { execFileSync, spawn, spawnSync } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	disposeUiPartStage,
	stageUiPartBundle
} from '../src/commands/development-tooling/factory-command/factoryRunUiPartTransportPlan';
import {
	assertSafeTarEntries,
	buildSingleSshSpec,
	executeUiPartSingleSshTransport,
	extractVerifiedOutTar,
	type SingleSshRunner
} from '../src/commands/development-tooling/factory-command/factoryRunUiPartSingleSsh';
import {
	isSingleSshFallbackableTransportError,
	runUiPartOverTransport
} from '../src/commands/development-tooling/factory-command/factoryRunUiPartLocalRunner';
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

function runBash(remoteCmdArg: string, stdin: Buffer, fakeHome: string) {
	// remoteCmdArg is `/bin/bash -c '...'` — run it through `/bin/sh -c` just as sshd does
	const res = spawnSync('/bin/sh', ['-c', remoteCmdArg], {
		input: stdin,
		env: { ...process.env, HOME: fakeHome },
		maxBuffer: 16 * 1024 * 1024
	});
	return {
		exitCode: res.status ?? 1,
		stdout: res.stdout ?? Buffer.alloc(0),
		stderr: (res.stderr ?? Buffer.alloc(0)).toString('utf8')
	};
}

/** Build a minimal 1-entry POSIX ustar archive with an arbitrary header path name. */
function makeRawTar(entryName: string, content = 'x'): Buffer {
	const header = Buffer.alloc(512, 0);
	header.write(entryName, 0, Math.min(100, entryName.length), 'utf8');
	header.write('0000644\0', 100, 8, 'ascii');
	header.write('0000000\0', 108, 8, 'ascii');
	header.write('0000000\0', 116, 8, 'ascii');
	header.write(content.length.toString(8).padStart(11, '0') + '\0', 124, 12, 'ascii');
	header.write('00000000000\0', 136, 12, 'ascii');
	header.fill(0x20, 148, 156);
	header.write('0', 156, 1, 'ascii');
	header.write('ustar\0', 257, 6, 'ascii');
	header.write('00', 263, 2, 'ascii');
	let sum = 0;
	for (let i = 0; i < 512; i += 1) sum += header[i];
	header.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'ascii');
	const body = Buffer.alloc(512, 0);
	body.write(content, 0, content.length, 'utf8');
	return Buffer.concat([header, body, Buffer.alloc(1024, 0)]);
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

describe('Single-SSH UI part transport hardened (/bin/bash, required HEAD, plain mkdir, HUP cleanup, safe tar)', () => {
	it('runs in 1 /bin/bash SSH call, verifies tar sha256, cleans up own folder+ref, and preserves siblings', async () => {
		const envHome = setupFakeHome(OK_REMOTE_STUB);
		const staged = stageUiPartBundle(makeInput(envHome.headCommit), {
			localRepoRoot: process.cwd(),
			remoteRepoDir: 'projects/harness-test'
		});
		let calls = 0;
		const runner: SingleSshRunner = async (argv, stdin) => {
			calls += 1;
			expect(argv.slice(0, 5)).toEqual(['tracker', 'host-work', 'ssh', 'test-render-worker', '--']);
			expect(argv.at(-1)).toMatch(/^\/bin\/bash -c /);
			return runBash(argv.at(-1)!, stdin, envHome.fakeHome);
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
			expect(existsSync(join(envHome.fakeHome, spec.stage))).toBe(false);
			const refs = execFileSync('git', ['show-ref'], { cwd: envHome.fakeRepo, encoding: 'utf8' });
			expect(refs).not.toContain('refs/harness/ui-plans/');
			expect(readFileSync(envHome.siblingA, 'utf8')).toBe('must-survive-a');
			expect(readFileSync(envHome.siblingB, 'utf8')).toBe('must-survive-b');
			expect(readFileSync(envHome.siblingOther, 'utf8')).toBe('must-survive-other');
		} finally {
			disposeUiPartStage(staged.stageDir);
			rmSync(envHome.fakeHome, { recursive: true, force: true });
		}
	});

	it('refuses missing commandCommit and fails closed on HEAD mismatch without touching folders', async () => {
		const envHome = setupFakeHome(OK_REMOTE_STUB);
		const staged = stageUiPartBundle(makeInput(envHome.headCommit), {
			localRepoRoot: process.cwd(),
			remoteRepoDir: 'projects/harness-test'
		});
		try {
			expect(() =>
				buildSingleSshSpec(staged.plan, { commandCommit: '' })
			).toThrow(/Invalid command commit/);
			const runner: SingleSshRunner = async (argv, stdin) =>
				runBash(argv.at(-1)!, stdin, envHome.fakeHome);
			await expect(
				executeUiPartSingleSshTransport(staged.plan, runner, {
					commandCommit: 'f'.repeat(40),
					env: { TRACKER_RUN_ID: '1' }
				})
			).rejects.toMatchObject({ stderr: expect.stringContaining('Command commit mismatch') });
		} finally {
			disposeUiPartStage(staged.stageDir);
			rmSync(envHome.fakeHome, { recursive: true, force: true });
		}
	});

	it('refuses on stage-dir name collision (plain mkdir exit 5) and NEVER deletes the existing folder or pre-existing ref', async () => {
		const envHome = setupFakeHome(OK_REMOTE_STUB);
		const staged = stageUiPartBundle(makeInput(envHome.headCommit), {
			localRepoRoot: process.cwd(),
			remoteRepoDir: 'projects/harness-test'
		});
		try {
			const spec = buildSingleSshSpec(staged.plan, { commandCommit: envHome.headCommit });
			const existingStage = join(envHome.fakeHome, spec.stage);
			mkdirSync(existingStage, { recursive: true });
			writeFileSync(join(existingStage, 'foreign.txt'), 'do-not-delete');
			execFileSync('git', ['update-ref', spec.planRef, envHome.headCommit], { cwd: envHome.fakeRepo });

			const runner: SingleSshRunner = async (argv, stdin) =>
				runBash(argv.at(-1)!, stdin, envHome.fakeHome);
			await expect(
				executeUiPartSingleSshTransport(staged.plan, runner, {
					commandCommit: envHome.headCommit,
					env: { TRACKER_RUN_ID: '1' }
				})
			).rejects.toMatchObject({
				exitCode: 5,
				stderr: expect.stringContaining('Remote stage dir already exists')
			});
			// Pre-existing folder AND pre-existing ref must BOTH survive untouched!
			expect(readFileSync(join(existingStage, 'foreign.txt'), 'utf8')).toBe('do-not-delete');
			const refs = execFileSync('git', ['show-ref'], { cwd: envHome.fakeRepo, encoding: 'utf8' });
			expect(refs).toContain(spec.planRef);
		} finally {
			disposeUiPartStage(staged.stageDir);
			rmSync(envHome.fakeHome, { recursive: true, force: true });
		}
	});

	it('kills own child process and cleans up own folder on SIGHUP disconnect while preserving siblings', async () => {
		const pidFile = join(tmpdir(), `harness-hup-child-${Date.now()}.pid`);
		const slowStub = `
import { writeFileSync } from 'node:fs';
writeFileSync(${JSON.stringify(pidFile)}, String(process.pid));
setInterval(() => {}, 1000);
`;
		const envHome = setupFakeHome(slowStub);
		const staged = stageUiPartBundle(makeInput(envHome.headCommit), {
			localRepoRoot: process.cwd(),
			remoteRepoDir: 'projects/harness-test'
		});
		try {
			const spec = buildSingleSshSpec(staged.plan, { commandCommit: envHome.headCommit });
			const inTar = readFileSync(spec.inTarPath);
			const child = spawn('/bin/bash', ['-c', spec.remoteScript], {
				env: { ...process.env, HOME: envHome.fakeHome }
			});
			child.stdin.end(inTar);
			// Wait until bun child writes its PID
			const deadline = Date.now() + 8000;
			while (!existsSync(pidFile) && Date.now() < deadline) {
				await new Promise((r) => setTimeout(r, 50));
			}
			expect(existsSync(pidFile)).toBe(true);
			const bunPid = Number(readFileSync(pidFile, 'utf8').trim());
			expect(bunPid).toBeGreaterThan(0);

			// Simulate SSH connection drop (SIGHUP)
			child.kill('SIGHUP');
			await new Promise<void>((resolve) => child.once('exit', () => resolve()));

			// Own stage folder removed, siblings survive, own bun child process terminated
			expect(existsSync(join(envHome.fakeHome, spec.stage))).toBe(false);
			expect(readFileSync(envHome.siblingA, 'utf8')).toBe('must-survive-a');
			expect(readFileSync(envHome.siblingB, 'utf8')).toBe('must-survive-b');
			let alive = true;
			try {
				process.kill(bunPid, 0);
			} catch {
				alive = false;
			}
			expect(alive).toBe(false);
		} finally {
			disposeUiPartStage(staged.stageDir);
			rmSync(envHome.fakeHome, { recursive: true, force: true });
			rmSync(pidFile, { force: true });
		}
	});

	it('returns stderr + failed-states on failure and refuses unsafe returned tar entries (abs, .., symlink)', async () => {
		const envHome = setupFakeHome(FAIL_REMOTE_STUB);
		const staged = stageUiPartBundle(makeInput(envHome.headCommit), {
			localRepoRoot: process.cwd(),
			remoteRepoDir: 'projects/harness-test'
		});
		const runner: SingleSshRunner = async (argv, stdin) =>
			runBash(argv.at(-1)!, stdin, envHome.fakeHome);
		const scratch = mkdtempSync(join(tmpdir(), 'harness-bad-tar-'));
		try {
			const spec = buildSingleSshSpec(staged.plan, { commandCommit: envHome.headCommit });
			await expect(
				executeUiPartSingleSshTransport(staged.plan, runner, {
					commandCommit: envHome.headCommit,
					env: { TRACKER_RUN_ID: '1' }
				})
			).rejects.toMatchObject({
				transportStep: 'run-remote',
				stderr: expect.stringContaining('Missing h1 on PageHeading')
			});
			expect(readFileSync(join(staged.stageDir, 'returned', 'failed-states', 'fail.txt'), 'utf8')).toBe(
				'diagnostic'
			);
			expect(existsSync(join(envHome.fakeHome, spec.stage))).toBe(false);

			// 1. Symlink entry refused
			const symDir = join(scratch, 'sym');
			mkdirSync(symDir, { recursive: true });
			symlinkSync('/etc/passwd', join(symDir, 'evil-link'));
			const symTar = join(scratch, 'sym.tar');
			execFileSync('tar', ['-cf', symTar, '-C', symDir, 'evil-link']);
			expect(() => assertSafeTarEntries(symTar)).toThrow(/non-file\/dir type "l"/);

			// 2. Absolute path entry refused
			const absTar = join(scratch, 'abs.tar');
			writeFileSync(absTar, makeRawTar('/tmp/pwned.txt'));
			expect(() => assertSafeTarEntries(absTar)).toThrow(/absolute path refused/);

			// 3. Traversal ".." entry refused
			const travTar = join(scratch, 'trav.tar');
			writeFileSync(travTar, makeRawTar('../escape.txt'));
			expect(() => assertSafeTarEntries(travTar)).toThrow(/traversal path refused/);

			// 4. Truncated out.tar refused
			const fakeOut = Buffer.from(`HARNESS_OUT_TAR bytes=100 sha256=${'a'.repeat(64)}\nshort`);
			expect(() => extractVerifiedOutTar(fakeOut, join(staged.stageDir, 'returned'))).toThrow(
				/Returned tar truncated: expected 100 bytes, got 5/
			);
		} finally {
			disposeUiPartStage(staged.stageDir);
			rmSync(envHome.fakeHome, { recursive: true, force: true });
			rmSync(scratch, { recursive: true, force: true });
		}
	});

	it('defaults to single-ssh with transportRoute in proof, falls back ONLY on transport errors (never failed checks), and clears CHILD_PID after wait', async () => {
		const envHome = setupFakeHome(OK_REMOTE_STUB);
		const outDir = mkdtempSync(join(tmpdir(), 'harness-single-default-out-'));
		const input = makeInput(envHome.headCommit);
		try {
			// Verify CHILD_PID="" immediately follows wait "$CHILD_PID"
			const probe = stageUiPartBundle(input, {
				localRepoRoot: process.cwd(),
				remoteRepoDir: 'projects/harness-test'
			});
			try {
				const spec = buildSingleSshSpec(probe.plan, { commandCommit: envHome.headCommit });
				expect(spec.remoteScript).toMatch(/wait "\$CHILD_PID" \|\| rc=\$\?\nCHILD_PID=""/);
			} finally {
				disposeUiPartStage(probe.stageDir);
			}

			// 1. Default single-ssh success records transportRoute: 'single-ssh'
			let legacyCalls = 0;
			const okRes = await runUiPartOverTransport(input, {
				outDir: join(outDir, 'ok'),
				localRepoRoot: process.cwd(),
				remoteRepoDir: 'projects/harness-test',
				commandCommit: envHome.headCommit,
				singleSshRunner: async (argv, stdin) => runBash(argv.at(-1)!, stdin, envHome.fakeHome),
				runner: async () => {
					legacyCalls += 1;
					return { exitCode: 0, stdout: '', stderr: '' };
				},
				env: { TRACKER_RUN_ID: '1' }
			});
			expect(okRes.transportRoute).toBe('single-ssh');
			expect(legacyCalls).toBe(0);

			// 2. Failed UI check does NOT fall back to legacy route
			const failHome = setupFakeHome(FAIL_REMOTE_STUB);
			try {
				await expect(
					runUiPartOverTransport(makeInput(failHome.headCommit), {
						outDir: join(outDir, 'fail-check'),
						localRepoRoot: process.cwd(),
						remoteRepoDir: 'projects/harness-test',
						commandCommit: failHome.headCommit,
						singleSshRunner: async (argv, stdin) => runBash(argv.at(-1)!, stdin, failHome.fakeHome),
						runner: async () => {
							legacyCalls += 1;
							return { exitCode: 0, stdout: '', stderr: '' };
						},
						env: { TRACKER_RUN_ID: '1' }
					})
				).rejects.toMatchObject({ stderr: expect.stringContaining('Missing h1 on PageHeading') });
				expect(legacyCalls).toBe(0);
			} finally {
				rmSync(failHome.fakeHome, { recursive: true, force: true });
			}

			// 3. Transport error (exit 255 ssh drop) DOES trigger fallback classification
			expect(
				isSingleSshFallbackableTransportError(
					Object.assign(new Error('Transport step failed: run-remote'), {
						exitCode: 255,
						stderr: 'ssh: connection reset by peer'
					})
				)
			).toBe(true);
			expect(
				isSingleSshFallbackableTransportError(
					Object.assign(new Error('Transport step failed: run-remote'), {
						exitCode: 1,
						stderr: 'UI part remote failed [stage=render]: Eye review hard check failed'
					})
				)
			).toBe(false);
		} finally {
			rmSync(envHome.fakeHome, { recursive: true, force: true });
			rmSync(outDir, { recursive: true, force: true });
		}
	});
});
