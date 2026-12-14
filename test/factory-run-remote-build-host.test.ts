import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { resolveAcceptedReceiptCode } from '../src/commands/development-tooling/factory-command/acceptedReceiptChain';
import {
	buildStagedInputEnvExports,
	NON_GIT_BUILD_INPUT_SPEC,
	stageNonGitBuildInputs
} from '../src/commands/development-tooling/factory-command/factoryRunNonGitInputs';
import { readReceiptWithCorrection } from '../src/commands/development-tooling/factory-command/factoryRunReceiptRead';
import { parseVerifiedReceipt } from '../src/commands/development-tooling/factory-command/v7PreviewReceipt';
import { remoteBuildOptions } from '../src/commands/development-tooling/factory-command/registerFactoryRun';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { prepareUiBuildRunInputs } from '../src/commands/development-tooling/factory-command/factoryRunUiInputs';
import {
	readPlanShaForBaseDir,
	resolveResumeCodeBase
} from '../src/commands/development-tooling/factory-command/uiWiringResumeBase';
import {
	buildRemoteBranchExportLines,
	importRemoteBuildBranch,
	probeRemoteBuildHost,
	runFactoryOnBuildHost,
	smokeRemoteBuildHost
} from '../src/commands/development-tooling/factory-command/factoryRunRemoteBuildHost';
import { gitPushAction } from '../src/commands/development-tooling/factory-command/factoryRunAdapterRegistry';
import { readBuildReceipt } from '../src/commands/development-tooling/factory-command/factoryRunEffects';
import { ensureInitialLiveBuildReceipt } from '../src/commands/development-tooling/factory-command/uiInitialBuildReceipt';
import { deriveReusablePartsRegistry } from '../src/commands/development-tooling/factory-command/uiWiringReusableParts';
import type { RemoteBuildHostExec } from '../src/commands/development-tooling/factory-command/factoryRunRemoteBuildHost.types';
import {
	buildRemotePlanFetchScript,
	buildRemotePlanVerifyScript,
	createReadOnlyDeltaBundle,
	ensureRemotePlanCommit
} from '../src/commands/development-tooling/factory-command/factoryRunRemotePlanSync';
import {
	buildPrepareApplyScript,
	prepareRemoteBuildHost
} from '../src/commands/development-tooling/factory-command/factoryRunRemotePrepareHost';
import {
	assertNoSecretFilesInDir,
	assertSafeRemoteBuildRepoDir,
	assertSafeRemoteBuildRunFolder,
	buildRemoteItemLockLines,
	buildSafeRemoteBuildCleanupCmd,
	buildSafeRemoteBuildRsyncArgv,
	resolveExpectedRemoteCommit,
	resolveRemoteBuildConcurrency
} from '../src/commands/development-tooling/factory-command/factoryRunRemoteBuildHostSafety';
import { withTempDir } from './support/temporary';

const EXPECTED_COMMIT = 'a'.repeat(40);
const OK_PROBE_STDOUT = [
	'RAN_ON=harbor-mbp-2',
	'AGY_SIGNED_IN=1',
	'LOAD=4.80 5.10 5.25',
	'CORES=10',
	'FREE_DISK_GB=210.5',
	'BUN=1.2.18',
	'SLOT_EXISTS=1',
	'SLOT_ENTRIES=0',
	`REPO_HEAD=${EXPECTED_COMMIT}`,
	'REPO_CLEAN=1'
].join('\n');

function makeFakePinsDir(root: string): string {
	const pinsDir = join(root, 'fake-pins');
	mkdirSync(pinsDir, { recursive: true });
	writeFileSync(
		join(pinsDir, 'ActionButton.input.json'),
		JSON.stringify({
			planCommit: EXPECTED_COMMIT,
			planPath: 'output/build-plans/ActionButton/plan.json',
			planSha256: 'a'.repeat(64)
		})
	);
	return pinsDir;
}

describe('remote --build-host and --probe', () => {
	test('refuses without tracker host-work lease (TRACKER_RUN_ID) and never spawns direct ssh', async () => {
		let calls = 0;
		const exec: RemoteBuildHostExec = async () => {
			calls += 1;
			return { code: 0, stdout: Buffer.from(''), stderr: '' };
		};
		await expect(
			probeRemoteBuildHost('harbor-mbp-2', { env: {}, exec })
		).rejects.toMatchObject({ code: 'E_HOST_WORK_LEASE_REQUIRED' });
		await expect(
			runFactoryOnBuildHost({
				host: 'harbor-mbp-2',
				factoryName: 'UIBuildFactory',
				outDir: '/tmp/unused-out',
				model: 'gemini-4-hydrogen:medium',
				env: {},
				exec,
				quotaCheck: async () => ({ allowed: true, reason: 'ok', weeklyPercent: 50, fiveHourPercent: 80 })
			})
		).rejects.toMatchObject({ code: 'E_HOST_WORK_LEASE_REQUIRED' });
		expect(calls).toBe(0);
	});

	test('stops on 87% weekly quota BEFORE contacting MB2 and refuses Ember or unreleased dcnuc3', async () => {
		let calls = 0;
		const exec: RemoteBuildHostExec = async () => {
			calls += 1;
			return { code: 0, stdout: Buffer.from(OK_PROBE_STDOUT), stderr: '' };
		};
		await expect(
			runFactoryOnBuildHost({
				host: 'harbor-mbp-2',
				factoryName: 'UIBuildFactory',
				outDir: '/tmp/unused-out',
				model: 'gemini-4-hydrogen:medium',
				env: { TRACKER_RUN_ID: '4127' },
				exec,
				quotaCheck: async () => ({ allowed: false, reason: 'quota-weekly-stop' })
			})
		).rejects.toMatchObject({ code: 'E_GEMINI_QUOTA_STOP' });
		expect(calls).toBe(0);

		await expect(
			runFactoryOnBuildHost({
				host: 'harbor-mbp-2',
				factoryName: 'UIBuildFactory',
				outDir: '/tmp/unused-out',
				model: 'muse-ember-1.1:max',
				env: { TRACKER_RUN_ID: '4127' },
				exec
			})
		).rejects.toMatchObject({ code: 'E_BUILD_HOST_MODEL_REFUSED' });

		await expect(
			probeRemoteBuildHost('dcnuc3', { env: { TRACKER_RUN_ID: '4127' }, exec })
		).rejects.toMatchObject({ code: 'E_BUILD_HOST_NOT_RELEASED' });
		expect(calls).toBe(0);
	});

	test('probe runs ONE read-only call under one tracker host-work lease with no account data', async () => {
		const seen: Array<{ program: string; args: string[] }> = [];
		const exec: RemoteBuildHostExec = async (program, args) => {
			seen.push({ program, args });
			return {
				code: 0,
				stdout: Buffer.from(OK_PROBE_STDOUT + '\nEMAIL=secret@example.com\n'),
				stderr: ''
			};
		};
		const res = await probeRemoteBuildHost('harbor-mbp-2', {
			env: { TRACKER_RUN_ID: '4127' },
			exec
		});
		expect(seen).toHaveLength(1);
		expect(seen[0].program).toBe('tracker');
		expect(seen[0].args.slice(0, 4)).toEqual(['host-work', 'ssh', 'harbor-mbp-2', '--']);
		expect(res).toEqual({
			ok: true,
			host: 'harbor-mbp-2',
			ranOn: 'harbor-mbp-2',
			agySignedIn: true,
			load1: 4.8,
			load5: 5.1,
			load15: 5.25,
			cores: 10,
			loadBelow15: true,
			freeDiskGb: 210.5,
			bunVersion: '1.2.18',
			slotFolder: '$HOME/.cache/harness-remote-builds',
			slotFolderExists: true,
			slotFolderEntries: 0,
			repoHead: EXPECTED_COMMIT,
			repoClean: true
		});
		expect(JSON.stringify(res)).not.toContain('secret@example.com');
	});

	test('refuses to start when MB2 load1 >= 15', async () => {
		await withTempDir('remote-build-overload-', async (dir) => {
			const exec: RemoteBuildHostExec = async () => ({
				code: 0,
				stdout: Buffer.from(OK_PROBE_STDOUT.replace('4.80 5.10 5.25', '15.20 14.00 12.00')),
				stderr: ''
			});
			await expect(
				runFactoryOnBuildHost({
					host: 'harbor-mbp-2',
					factoryName: 'UIBuildFactory',
					outDir: join(dir, 'builds', 'Vault'),
					model: 'gemini-4-hydrogen:medium',
					expectedCommit: EXPECTED_COMMIT,
					env: { TRACKER_RUN_ID: '4127', HARNESS_REUSABLE_PARTS_DIR: makeFakePinsDir(dir) },
					exec,
					quotaCheck: async () => ({ allowed: true, reason: 'ok', weeklyPercent: 50, fiveHourPercent: 80 }),
					limiterOverrides: { stateDir: join(dir, 'muse-limiter'), totalMaxConcurrency: 4 },
					poolStateDir: join(dir, 'pool')
				})
			).rejects.toMatchObject({ code: 'E_BUILD_HOST_OVERLOADED' });
		});
	});

	test('counts in shared limiter, writes into fresh resume-<HHMMSS>/, preserves old receipt, and stamps host+model', async () => {
		await withTempDir('remote-build-e2e-', async (dir) => {
			const limiterDir = join(dir, 'muse-limiter');
			const poolDir = join(dir, 'pool');
			const outDir = join(dir, 'builds', 'Vault');
			const oldReceiptPath = join(outDir, 'run-receipt.json');
			const oldReceiptText = JSON.stringify({ name: 'UIBuildFactory', model: 'muse-ember-1.1:medium', status: 'failed' }) + '\n';
			mkdirSync(join(outDir, 'rejected', '5'), { recursive: true });
			writeFileSync(oldReceiptPath, oldReceiptText);
			writeFileSync(join(outDir, 'rejected', '5', 'bundle.json'), '{"ok":true}\n');

			const fixedNow = new Date('2026-12-14T11:40:00Z');
			const expectedResumeDir = join(outDir, 'resume-114000');
			let slotsDuringRun = 0;
			let sawBaseFlag = false;
			const calls: string[][] = [];

			const exec: RemoteBuildHostExec = async (program, args) => {
				expect(program).toBe('tracker');
				expect(args.slice(0, 4)).toEqual(['host-work', 'ssh', 'harbor-mbp-2', '--']);
				expect(args).not.toContain('--delete');
				expect(args).not.toContain('--relative');
				calls.push(args);
				const joined = args.join(' ');
				if (joined.includes('AGY_SIGNED_IN=')) {
					return { code: 0, stdout: Buffer.from(OK_PROBE_STDOUT), stderr: '' };
				}
				if (joined.includes('build run-factory')) {
					sawBaseFlag = joined.includes('--base') && joined.includes('/in/base');
					const state = JSON.parse(readFileSync(join(limiterDir, 'state.json'), 'utf8')) as {
						slots: unknown[];
					};
					slotsDuringRun = state.slots.length;
					return { code: 0, stdout: Buffer.from('{}'), stderr: '' };
				}
				if (args.includes('rsync') && joined.includes('/out/')) {
					mkdirSync(expectedResumeDir, { recursive: true });
					writeFileSync(
						join(expectedResumeDir, 'run-receipt.json'),
						JSON.stringify({
							name: 'UIBuildFactory',
							flow: 'build-ui',
							mode: 'live',
							status: 'passed',
							steps: [],
							costUsd: 0,
							paidCalls: 0,
							modelCalls: 1,
							actions: [],
							receiptPath: '/remote/out/run-receipt.json'
						})
					);
				}
				return { code: 0, stdout: Buffer.from(''), stderr: '' };
			};

			const receipt = await runFactoryOnBuildHost({
				host: 'harbor-mbp-2',
				factoryName: 'UIBuildFactory',
				outDir,
				baseDir: 'rejected/5',
				model: 'gemini-4-hydrogen:medium',
				modelReason: 'overflow to MB2',
				expectedCommit: EXPECTED_COMMIT,
				inputs: { page: 'Vault' },
				now: () => fixedNow,
				env: { TRACKER_RUN_ID: '4127', HARNESS_REUSABLE_PARTS_DIR: makeFakePinsDir(dir) },
				exec,
				quotaCheck: async () => ({ allowed: true, reason: 'ok', weeklyPercent: 40, fiveHourPercent: 90 }),
				limiterOverrides: { stateDir: limiterDir, totalMaxConcurrency: 4 },
				poolStateDir: poolDir
			});

			expect(slotsDuringRun).toBe(1);
			expect(sawBaseFlag).toBe(true);
			const afterState = JSON.parse(readFileSync(join(limiterDir, 'state.json'), 'utf8')) as {
				slots: unknown[];
			};
			expect(afterState.slots.length).toBe(0);
			expect(receipt.buildHost).toBe('harbor-mbp-2');
			expect(receipt.ranOn).toBe('harbor-mbp-2');
			expect(receipt.model).toBe('gemini-4-hydrogen:medium');
			expect(receipt.receiptPath).toBe(join(expectedResumeDir, 'run-receipt.json'));
			// Old receipt MUST remain byte-for-byte untouched
			expect(readFileSync(oldReceiptPath, 'utf8')).toBe(oldReceiptText);
			expect(calls.some((a) => a.includes('rsync'))).toBe(true);
		});
	});

	test('remote ends without receipt: preserves old receipt untouched and writes 40-line failure file in resume-<HHMMSS>/', async () => {
		await withTempDir('remote-build-no-receipt-', async (dir) => {
			const outDir = join(dir, 'builds', 'Scheduled');
			const oldReceiptPath = join(outDir, 'run-receipt.json');
			const oldReceiptText = JSON.stringify({ name: 'UIBuildFactory', model: 'muse-ember-1.1:medium', status: 'failed' }) + '\n';
			mkdirSync(outDir, { recursive: true });
			writeFileSync(oldReceiptPath, oldReceiptText);

			const fiftyLines = Array.from({ length: 50 }, (_, i) => `remote-err-line-${i + 1}`).join('\n');
			const fixedNow = new Date('2026-12-14T11:41:02Z');
			const exec: RemoteBuildHostExec = async (_program, args) => {
				const joined = args.join(' ');
				if (joined.includes('AGY_SIGNED_IN=')) {
					return { code: 0, stdout: Buffer.from(OK_PROBE_STDOUT), stderr: '' };
				}
				if (joined.includes('build run-factory')) {
					return { code: 1, stdout: Buffer.from(''), stderr: fiftyLines };
				}
				return { code: 0, stdout: Buffer.from(''), stderr: '' };
			};

			await expect(
				runFactoryOnBuildHost({
					host: 'harbor-mbp-2',
					factoryName: 'UIBuildFactory',
					outDir,
					model: 'gemini-4-hydrogen:medium',
					expectedCommit: EXPECTED_COMMIT,
					now: () => fixedNow,
					env: { TRACKER_RUN_ID: '4127', HARNESS_REUSABLE_PARTS_DIR: makeFakePinsDir(dir) },
					exec,
					quotaCheck: async () => ({ allowed: true, reason: 'ok', weeklyPercent: 40, fiveHourPercent: 90 }),
					limiterOverrides: { stateDir: join(dir, 'muse-limiter'), totalMaxConcurrency: 4 },
					poolStateDir: join(dir, 'pool')
				})
			).rejects.toMatchObject({ code: 'E_REMOTE_RUN_WITHOUT_RECEIPT', exitCode: 1 });

			// Old receipt MUST NOT be modified
			expect(readFileSync(oldReceiptPath, 'utf8')).toBe(oldReceiptText);
			const failureFile = join(outDir, 'resume-114102', 'remote-run-without-receipt.json');
			expect(existsSync(failureFile)).toBe(true);
			const report = JSON.parse(readFileSync(failureFile, 'utf8')) as {
				error: string;
				exitCode: number;
				host: string;
				model: string;
				outputTail: string[];
			};
			expect(report.error).toBe('remote run without receipt');
			expect(report.exitCode).toBe(1);
			expect(report.host).toBe('harbor-mbp-2');
			expect(report.model).toBe('gemini-4-hydrogen:medium');
			expect(report.outputTail).toHaveLength(40);
			expect(report.outputTail[0]).toBe('remote-err-line-11');
			expect(report.outputTail[39]).toBe('remote-err-line-50');
			expect(existsSync(join(outDir, 'resume-114102', 'remote-run.log'))).toBe(true);
		});
	});

	test('refuses projects/harness, commit mismatch, dirty remote repo, and releases slots+lease on signal abort', async () => {
		expect(() => assertSafeRemoteBuildRepoDir('projects/harness')).toThrow(/E_UNSAFE_REMOTE_BUILD_REPO/);
		expect(assertSafeRemoteBuildRepoDir('.cache/harness-remote-builds/repo')).toBe(
			'.cache/harness-remote-builds/repo'
		);

		await withTempDir('remote-build-guards-', async (dir) => {
			const wrongCommitProbe = OK_PROBE_STDOUT.replace(EXPECTED_COMMIT, 'b'.repeat(40));
			const pinsDir = makeFakePinsDir(dir);
			await expect(
				runFactoryOnBuildHost({
					host: 'harbor-mbp-2',
					factoryName: 'UIBuildFactory',
					outDir: join(dir, 'builds', 'ActionButton'),
					model: 'gemini-4-hydrogen:medium',
					expectedCommit: EXPECTED_COMMIT,
					env: { TRACKER_RUN_ID: '4127', HARNESS_REUSABLE_PARTS_DIR: pinsDir },
					exec: async () => ({ code: 0, stdout: Buffer.from(wrongCommitProbe), stderr: '' }),
					quotaCheck: async () => ({ allowed: true, reason: 'ok', weeklyPercent: 40, fiveHourPercent: 90 }),
					limiterOverrides: { stateDir: join(dir, 'limiter1'), totalMaxConcurrency: 4 },
					poolStateDir: join(dir, 'pool1')
				})
			).rejects.toMatchObject({ code: 'E_COMMIT_MISMATCH' });

			const dirtyProbe = OK_PROBE_STDOUT.replace('REPO_CLEAN=1', 'REPO_CLEAN=0');
			await expect(
				runFactoryOnBuildHost({
					host: 'harbor-mbp-2',
					factoryName: 'UIBuildFactory',
					outDir: join(dir, 'builds', 'ActionButton'),
					model: 'gemini-4-hydrogen:medium',
					expectedCommit: EXPECTED_COMMIT,
					env: { TRACKER_RUN_ID: '4127', HARNESS_REUSABLE_PARTS_DIR: pinsDir },
					exec: async () => ({ code: 0, stdout: Buffer.from(dirtyProbe), stderr: '' }),
					quotaCheck: async () => ({ allowed: true, reason: 'ok', weeklyPercent: 40, fiveHourPercent: 90 }),
					limiterOverrides: { stateDir: join(dir, 'limiter2'), totalMaxConcurrency: 4 },
					poolStateDir: join(dir, 'pool2')
				})
			).rejects.toMatchObject({ code: 'E_REMOTE_REPO_DIRTY' });

			// Signal abort releases both Hydrogen limiter slot and MB2 pool slot, and remote script traps signals
			const limiterDir = join(dir, 'limiter3');
			const poolDir = join(dir, 'pool3');
			const ac = new AbortController();
			let capturedRunScript = '';
			await expect(
				runFactoryOnBuildHost({
					host: 'harbor-mbp-2',
					factoryName: 'UIBuildFactory',
					outDir: join(dir, 'builds', 'ActionButton'),
					model: 'gemini-4-hydrogen:medium',
					expectedCommit: EXPECTED_COMMIT,
					signal: ac.signal,
					env: { TRACKER_RUN_ID: '4127', HARNESS_REUSABLE_PARTS_DIR: pinsDir },
					exec: async (_p, args, opts) => {
						const joined = args.join(' ');
						if (joined.includes('AGY_SIGNED_IN=')) {
							return { code: 0, stdout: Buffer.from(OK_PROBE_STDOUT), stderr: '' };
						}
						if (joined.includes('build run-factory')) {
							capturedRunScript = joined;
							ac.abort(new Error('SIGTERM'));
							if (opts.signal?.aborted) throw new Error('Command aborted');
						}
						return { code: 0, stdout: Buffer.from(''), stderr: '' };
					},
					quotaCheck: async () => ({ allowed: true, reason: 'ok', weeklyPercent: 40, fiveHourPercent: 90 }),
					limiterOverrides: { stateDir: limiterDir, totalMaxConcurrency: 4 },
					poolStateDir: poolDir
				})
			).rejects.toThrow(/aborted/i);

			expect(capturedRunScript).toContain('trap "terminate_child; exit 143" TERM');
			expect(capturedRunScript).toContain('kill -TERM -- "-$CHILD_PID"');
			expect(capturedRunScript).toContain('exit 97');
			const limAfter = JSON.parse(readFileSync(join(limiterDir, 'state.json'), 'utf8')) as { slots: unknown[] };
			const poolAfter = JSON.parse(readFileSync(join(poolDir, 'slots.json'), 'utf8')) as { slots: unknown[] };
			expect(limAfter.slots).toHaveLength(0);
			expect(poolAfter.slots).toHaveLength(0);

			// Probe running on wrong computer is rejected with E_WRONG_REMOTE_HOST
			const wrongHostProbe = OK_PROBE_STDOUT.replace('RAN_ON=harbor-mbp-2', 'RAN_ON=daniel-primary-mbp');
			await expect(
				probeRemoteBuildHost('harbor-mbp-2', {
					env: { TRACKER_RUN_ID: '4127' },
					exec: async () => ({ code: 0, stdout: Buffer.from(wrongHostProbe), stderr: '' })
				})
			).rejects.toMatchObject({ code: 'E_WRONG_REMOTE_HOST' });
		});
	});

	test('readReceiptWithCorrection applies matching targetSha256 correction and ignores mismatched hash', async () => {
		await withTempDir('receipt-correction-', async (dir) => {
			const receiptPath = join(dir, 'run-receipt.json');
			const body = JSON.stringify({ name: 'UIBuildFactory', status: 'failed', buildHost: 'harbor-mbp-2' }, null, 2) + '\n';
			writeFileSync(receiptPath, body);
			const sha = createHash('sha256').update(body).digest('hex');
			writeFileSync(
				join(dir, 'run-receipt.correction.json'),
				JSON.stringify({
					version: 1,
					targetFile: 'run-receipt.json',
					targetSha256: sha,
					recordedAt: '2026-12-14T11:39:00Z',
					wrongSince: '2026-12-14T11:37:33Z',
					fields: {
						buildHost: { wrongValue: 'harbor-mbp-2', correctedValue: null, reason: 'false stamp' }
					}
				})
			);
			const corrected = readReceiptWithCorrection(receiptPath);
			expect(corrected.buildHost).toBeUndefined();
			expect(corrected.name).toBe('UIBuildFactory');

			// Mismatched hash leaves receipt unchanged -> buildHost without matching ranOn is rejected as invalid
			writeFileSync(
				join(dir, 'run-receipt.correction.json'),
				JSON.stringify({
					version: 1,
					targetFile: 'run-receipt.json',
					targetSha256: '0'.repeat(64),
					recordedAt: '2026-12-14T11:39:00Z',
					wrongSince: '2026-12-14T11:37:33Z',
					fields: {
						buildHost: { wrongValue: 'harbor-mbp-2', correctedValue: null, reason: 'stale' }
					}
				})
			);
			expect(() => readReceiptWithCorrection(receiptPath)).toThrow(/E_INVALID_RECEIPT_HOST/);

			// Receipt with matching buildHost and ranOn is valid
			const validPath = join(dir, 'valid-receipt.json');
			writeFileSync(
				validPath,
				JSON.stringify({ name: 'UIBuildFactory', status: 'passed', buildHost: 'harbor-mbp-2', ranOn: 'harbor-mbp-2' }) + '\n'
			);
			expect(readReceiptWithCorrection(validPath).ranOn).toBe('harbor-mbp-2');
		});
	});

	test('fake-home sibling safety, rsync -n -i dry run, odd folder refusal, and secret copy refusal', async () => {
		for (const bad of ['', '.', '..', '/', '.cache/harness-remote-builds', '.cache/harness-remote-builds/build-1234567890ab; rm -rf /']) {
			expect(() => assertSafeRemoteBuildRunFolder(bad)).toThrow(/Remote build folder refused/);
		}
		const rsyncArgv = buildSafeRemoteBuildRsyncArgv('harbor-mbp-2', '/tmp/src/', 'harbor-mbp-2:dst/');
		expect(rsyncArgv).not.toContain('--delete');
		expect(rsyncArgv).not.toContain('--relative');
		expect(rsyncArgv).toContain('--exclude=.env');
		expect(rsyncArgv).toContain('--exclude=auth.json');

		await withTempDir('remote-build-fake-home-', async (fakeHome) => {
			const secretDir = join(fakeHome, 'bad-stage');
			mkdirSync(secretDir, { recursive: true });
			writeFileSync(join(secretDir, '.env'), 'TOKEN=secret\n');
			expect(() => assertNoSecretFilesInDir(secretDir)).toThrow(/E_SECRET_COPY_REFUSED/);

			const parent = join(fakeHome, '.cache', 'harness-remote-builds');
			const runRel = '.cache/harness-remote-builds/build-1234567890ab-abcdef123456';
			const runAbs = join(fakeHome, runRel);
			const siblingRun = join(parent, 'build-ffffffffffff-999999999999');
			mkdirSync(join(fakeHome, '.ssh'), { recursive: true });
			mkdirSync(siblingRun, { recursive: true });
			mkdirSync(join(runAbs, 'in'), { recursive: true });
			writeFileSync(join(fakeHome, 'sibling.txt'), 'keep-home\n');
			writeFileSync(join(fakeHome, '.ssh', 'keep_key'), 'keep-key\n');
			writeFileSync(join(siblingRun, 'keep.txt'), 'keep-sibling-build\n');
			writeFileSync(join(runAbs, 'in', 'inputs.json'), '{"page":"Vault"}\n');

			const dry = execFileSync(
				'rsync',
				['-n', '-i', '-rt', join(runAbs, 'in') + '/', join(fakeHome, 'dry-dest') + '/'],
				{ encoding: 'utf8' }
			);
			expect(dry).toContain('inputs.json');
			expect(dry).not.toContain('*deleting');

			execFileSync('/bin/bash', ['-c', buildSafeRemoteBuildCleanupCmd(runRel)], {
				env: { ...process.env, HOME: fakeHome }
			});
			expect(existsSync(runAbs)).toBe(false);
			expect(readFileSync(join(fakeHome, 'sibling.txt'), 'utf8')).toBe('keep-home\n');
			expect(readFileSync(join(fakeHome, '.ssh', 'keep_key'), 'utf8')).toBe('keep-key\n');
			expect(readFileSync(join(siblingRun, 'keep.txt'), 'utf8')).toBe('keep-sibling-build\n');
		});
	});

	test('refusal writes remote-run.log with reason, and missing non-git inputs refuse before any remote call', async () => {
		await withTempDir('remote-build-refusal-log-', async (dir) => {
			const outDir = join(dir, 'builds', 'ActionButton');
			const fixedNow = new Date('2026-12-14T12:05:00Z');
			let remoteCalls = 0;

			await expect(
				runFactoryOnBuildHost({
					host: 'harbor-mbp-2',
					factoryName: 'UIBuildFactory',
					outDir,
					findingsFile: join(dir, 'missing-findings.md'),
					model: 'gemini-4-hydrogen:medium',
					expectedCommit: EXPECTED_COMMIT,
					now: () => fixedNow,
					env: { TRACKER_RUN_ID: '4127', HARNESS_REUSABLE_PARTS_DIR: makeFakePinsDir(dir) },
					exec: async () => {
						remoteCalls += 1;
						return { code: 0, stdout: Buffer.from(OK_PROBE_STDOUT), stderr: '' };
					},
					quotaCheck: async () => ({ allowed: true, reason: 'ok', weeklyPercent: 40, fiveHourPercent: 90 }),
					limiterOverrides: { stateDir: join(dir, 'limiter'), totalMaxConcurrency: 4 },
					poolStateDir: join(dir, 'pool')
				})
			).rejects.toMatchObject({ code: 'E_REQUIRED_INPUT_MISSING' });
			expect(remoteCalls).toBe(0);
			const refusalLog = join(outDir, 'resume-120500', 'remote-run.log');
			expect(existsSync(refusalLog)).toBe(true);
			const logText = readFileSync(refusalLog, 'utf8');
			expect(logText).toContain('refused=true');
			expect(logText).toContain('code=E_REQUIRED_INPUT_MISSING');

			expect(resolveExpectedRemoteCommit(dir, EXPECTED_COMMIT)).toBe(EXPECTED_COMMIT);
			expect(() => resolveExpectedRemoteCommit(dir)).toThrow(/E_EXPECTED_COMMIT_REQUIRED/);
		});
	});

	test('prepareRemoteBuildHost dry-run lists writes and fake-home apply preserves planted neighbours', async () => {
		const dry = await prepareRemoteBuildHost({
			host: 'harbor-mbp-2',
			commit: EXPECTED_COMMIT,
			dryRun: true
		});
		expect(dry.ok).toBe(true);
		expect(dry.dryRun).toBe(true);
		expect(dry.remoteRepoDir).toBe('.cache/harness-remote-builds/repo');
		expect(dry.plannedWrites.join('\n')).toContain(EXPECTED_COMMIT);
		expect(dry.plannedWrites.join('\n')).toContain('never written');

		await withTempDir('prepare-host-fake-home-', async (dir) => {
			const fakeHome = join(dir, 'home');
			const refRepo = join(fakeHome, 'projects', 'harness');
			const neighbourDir = join(fakeHome, '.cache', 'harness-remote-builds', 'neighbour-keep');
			mkdirSync(join(fakeHome, '.config', 'harness'), { recursive: true });
			mkdirSync(join(fakeHome, '.ssh'), { recursive: true });
			mkdirSync(refRepo, { recursive: true });
			mkdirSync(neighbourDir, { recursive: true });
			writeFileSync(join(fakeHome, '.config', 'harness', 'tracker.json'), JSON.stringify({ node: 'harbor-mbp-2' }));
			writeFileSync(join(fakeHome, '.ssh', 'keep_key'), 'keep-ssh\n');
			writeFileSync(join(neighbourDir, 'keep.txt'), 'keep-neighbour\n');

			const gitEnv = {
				...process.env,
				GIT_AUTHOR_NAME: 'Test',
				GIT_AUTHOR_EMAIL: 'test@example.com',
				GIT_COMMITTER_NAME: 'Test',
				GIT_COMMITTER_EMAIL: 'test@example.com'
			};
			execFileSync('git', ['-C', refRepo, 'init', '--quiet'], { env: gitEnv });
			mkdirSync(join(refRepo, 'src', 'cli'), { recursive: true });
			writeFileSync(join(refRepo, 'src', 'cli', 'index.ts'), 'export {};\n');
			writeFileSync(join(refRepo, 'file.txt'), 'v1\n');
			execFileSync('git', ['-C', refRepo, 'add', 'file.txt', 'src/cli/index.ts'], { env: gitEnv });
			execFileSync('git', ['-C', refRepo, 'commit', '-m', 'v1', '--quiet'], { env: gitEnv });
			const baseCommit = execFileSync('git', ['-C', refRepo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

			const srcRepo = join(dir, 'src-repo');
			execFileSync('git', ['clone', '--quiet', refRepo, srcRepo], { env: gitEnv });
			writeFileSync(join(srcRepo, 'file.txt'), 'v2\n');
			execFileSync('git', ['-C', srcRepo, 'add', 'file.txt'], { env: gitEnv });
			execFileSync('git', ['-C', srcRepo, 'commit', '-m', 'v2', '--quiet'], { env: gitEnv });
			const targetCommit = execFileSync('git', ['-C', srcRepo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
			execFileSync('git', ['-C', srcRepo, 'update-ref', 'refs/harness/prepare', targetCommit]);
			const bundleRel = '.cache/harness-remote-builds/prep-abcdef123456.bundle';
			execFileSync('git', ['-C', srcRepo, 'bundle', 'create', join(fakeHome, bundleRel), 'refs/harness/prepare', `^${baseCommit}`]);

			const applyCmd = buildPrepareApplyScript({
				host: 'harbor-mbp-2',
				remoteRepoDir: '.cache/harness-remote-builds/repo',
				referenceRepoDir: 'projects/harness',
				commit: targetCommit,
				bundleRelPath: bundleRel,
				skipInstall: true
			});
			execFileSync('/bin/sh', ['-c', applyCmd], { env: { ...gitEnv, HOME: fakeHome } });

			const preparedRepo = join(fakeHome, '.cache', 'harness-remote-builds', 'repo');
			expect(execFileSync('git', ['-C', preparedRepo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()).toBe(targetCommit);
			// Marker file written inside .git/ with commit + date, keeping worktree clean
			const markerPath = join(preparedRepo, '.git', 'harness-prepare-host.json');
			const marker = JSON.parse(readFileSync(markerPath, 'utf8')) as { createdBy: string; commit: string; updatedAt: string };
			expect(marker.createdBy).toBe('--prepare-host');
			expect(marker.commit).toBe(targetCommit);
			expect(marker.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
			expect(execFileSync('git', ['-C', preparedRepo, 'status', '--porcelain'], { encoding: 'utf8' }).trim()).toBe('');
			// Second call updates cleanly without error
			const secondCmd = buildPrepareApplyScript({
				host: 'harbor-mbp-2',
				remoteRepoDir: '.cache/harness-remote-builds/repo',
				referenceRepoDir: 'projects/harness',
				commit: targetCommit,
				skipInstall: true
			});
			execFileSync('/bin/sh', ['-c', secondCmd], { env: { ...gitEnv, HOME: fakeHome } });
			// Reference repo projects/harness stays at v1 untouched, neighbours survive, temp bundle deleted
			expect(execFileSync('git', ['-C', refRepo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()).toBe(baseCommit);
			expect(readFileSync(join(fakeHome, '.ssh', 'keep_key'), 'utf8')).toBe('keep-ssh\n');
			expect(readFileSync(join(neighbourDir, 'keep.txt'), 'utf8')).toBe('keep-neighbour\n');
			expect(existsSync(join(fakeHome, bundleRel))).toBe(false);

			// Foreign git worktree (where .git is a file, no --prepare-host marker) MUST be refused & untouched
			const foreignRel = '.cache/harness-remote-builds/foreign-worktree';
			const foreignAbs = join(fakeHome, foreignRel);
			mkdirSync(foreignAbs, { recursive: true });
			writeFileSync(join(foreignAbs, '.git'), 'gitdir: /some/other/worktree\n');
			writeFileSync(join(foreignAbs, 'foreign-file.txt'), 'do-not-delete\n');
			const foreignCmd = buildPrepareApplyScript({
				host: 'harbor-mbp-2',
				remoteRepoDir: foreignRel,
				referenceRepoDir: 'projects/harness',
				commit: targetCommit,
				skipInstall: true
			});
			let foreignErr = '';
			try {
				execFileSync('/bin/sh', ['-c', foreignCmd], {
					env: { ...gitEnv, HOME: fakeHome },
					stdio: 'pipe'
				});
			} catch (err) {
				foreignErr = String((err as { stderr?: Buffer }).stderr ?? '');
			}
			expect(foreignErr).toContain('foreign content in repo, not made by --prepare-host');
			expect(foreignErr).toContain('foreign-file.txt');
			expect(readFileSync(join(foreignAbs, 'foreign-file.txt'), 'utf8')).toBe('do-not-delete\n');
		});
	});

	test('smokeRemoteBuildHost runs real --smoke flow up to first model call with 0 model calls and exports HARNESS_REUSABLE_PARTS_DIR', async () => {
		await withTempDir('remote-build-smoke-', async (dir) => {
			const pinsDir = join(dir, 'pins');
			mkdirSync(pinsDir, { recursive: true });
			writeFileSync(
				join(pinsDir, 'ActionButton.input.json'),
				JSON.stringify({
					planCommit: EXPECTED_COMMIT,
					planPath: 'output/build-plans/ActionButton/plan.json',
					planSha256: 'a'.repeat(64)
				})
			);
			const seenScripts: string[] = [];
			const res = await smokeRemoteBuildHost({
				host: 'harbor-mbp-2',
				factoryName: 'UIBuildFactory',
				outDir: join(dir, 'builds', 'ActionButton'),
				expectedCommit: EXPECTED_COMMIT,
				trackerItem: '292g3r',
				inputs: { page: 'ActionButton', trackerItem: '292g3r' },
				env: { TRACKER_RUN_ID: '4127', HARNESS_REUSABLE_PARTS_DIR: pinsDir },
				exec: async (_p, args) => {
					const joined = args.join(' ');
					seenScripts.push(joined);
					if (joined.includes('AGY_SIGNED_IN=')) {
						return { code: 0, stdout: Buffer.from(OK_PROBE_STDOUT), stderr: '' };
					}
					if (joined.includes('--smoke')) {
						return {
							code: 0,
							stdout: Buffer.from(
								JSON.stringify({
									status: 'smoke',
									steps: [
										{ stepId: 'validate-build-request', status: 'passed' },
										{ stepId: 'resolve-tracker-item', status: 'passed' }
									],
									smokeStop: {
										reason: 'would-call-model',
										nextStep: 'code-part',
										message: 'would now call the model for code-part',
										passedSteps: ['validate-build-request', 'resolve-tracker-item']
									}
								})
							),
							stderr: ''
						};
					}
					return { code: 0, stdout: Buffer.from(''), stderr: '' };
				}
			});
			expect(res.ok).toBe(true);
			expect(res.status).toBe('smoke');
			expect(res.ranOn).toBe('harbor-mbp-2');
			expect(res.cliEntry).toBe('src/cli/index.ts');
			expect(res.passedSteps).toEqual(['validate-build-request', 'resolve-tracker-item']);
			expect(res.nextStep).toBe('code-part');
			expect(res.smokeMessage).toBe('would now call the model for code-part');
			expect(res.modelCalls).toBe(0);
			expect(
				seenScripts.some(
					(s) =>
						s.includes('src/cli/index.ts') &&
						s.includes('--smoke') &&
						s.includes('HARNESS_REUSABLE_PARTS_DIR=') &&
						s.includes('292g3r')
				)
			).toBe(true);
		});
	});

	test('fake-home checkout without output/: red without staging, green with staged HARNESS_REUSABLE_PARTS_DIR', async () => {
		expect(NON_GIT_BUILD_INPUT_SPEC.some((s) => s.envVar === 'HARNESS_REUSABLE_PARTS_DIR')).toBe(true);
		await withTempDir('fake-checkout-no-output-', async (dir) => {
			const cleanCheckout = join(dir, 'repo');
			const localSource = join(dir, 'primary');
			mkdirSync(cleanCheckout, { recursive: true });
			mkdirSync(join(localSource, 'output', 'ember', 'opus', 'pins'), { recursive: true });
			writeFileSync(
				join(localSource, 'output', 'ember', 'opus', 'pins', 'ActionButton.input.json'),
				JSON.stringify({
					planCommit: EXPECTED_COMMIT,
					planPath: 'output/build-plans/ActionButton/plan.json',
					planSha256: 'a'.repeat(64),
					approvedPlan: {
						kind: 'component',
						uiWiring: {
							target: 'ActionButton',
							bindings: [
								{
									component: 'packages/reports/src/built/components/ActionButton.svelte',
									kind: 'field',
									prop: 'actionLabel',
									label: 'Action label'
								}
							]
						}
					}
				})
			);
			writeFileSync(join(localSource, 'output', 'ember', 'opus', 'pins', 'index.json'), '{"parts":["ActionButton"]}\n');
			writeFileSync(join(localSource, 'output', 'ember', 'opus', 'pins', 'plans.bundle'), 'BIG-BUNDLE-DO-NOT-COPY');

			// RED without staging: clean checkout has no output/ -> missing locally refuses, reusable catalogue is empty
			expect(() =>
				stageNonGitBuildInputs({
					factoryName: 'UIBuildFactory',
					cwd: cleanCheckout,
					outDir: join(dir, 'builds', 'ActionButton'),
					env: {}
				})
			).toThrow(/E_REQUIRED_INPUT_MISSING.*reusable-parts/);
			expect(deriveReusablePartsRegistry(cleanCheckout, { env: {} })).toEqual([]);

			// GREEN with staging: staged into in/reusable-parts with hashes in stage-manifest.json, cleanCheckout untouched
			const staged = stageNonGitBuildInputs({
				factoryName: 'UIBuildFactory',
				cwd: localSource,
				outDir: join(dir, 'builds', 'ActionButton'),
				env: {}
			});
			try {
				expect(staged.hasReusableParts).toBe(true);
				expect(staged.manifestFiles.some((f) => f.path === 'reusable-parts/ActionButton.input.json')).toBe(true);
				expect(staged.manifestFiles.some((f) => f.path === 'reusable-parts/index.json')).toBe(true);
				expect(staged.manifestFiles.some((f) => f.path.includes('plans.bundle'))).toBe(false);
				expect(existsSync(join(staged.localStage, 'reusable-parts', 'plans.bundle'))).toBe(false);
				const exports = buildStagedInputEnvExports('.cache/harness-remote-builds/build-111111111111-222222222222', staged);
				expect(exports.some((e) => e.startsWith('export HARNESS_REUSABLE_PARTS_DIR='))).toBe(true);
				const found = deriveReusablePartsRegistry(cleanCheckout, {
					env: { HARNESS_REUSABLE_PARTS_DIR: join(staged.localStage, 'reusable-parts') }
				});
				expect(found.map((p) => p.name)).toContain('ActionButton');
				expect(existsSync(join(cleanCheckout, 'output'))).toBe(false);
			} finally {
				rmSync(staged.localStage, { recursive: true, force: true });
			}
		});
	});

	test('planCommit bundle sync keeps checkout on released commit, keeps source read-only, and refuses mismatches', async () => {
		await withTempDir('plan-sync-fake-home-', async (dir) => {
			const fakeHome = join(dir, 'home');
			const remoteRepo = join(fakeHome, '.cache', 'harness-remote-builds', 'repo');
			const pinRepo = join(dir, 'pins-work');
			mkdirSync(join(fakeHome, '.config', 'harness'), { recursive: true });
			mkdirSync(remoteRepo, { recursive: true });
			mkdirSync(pinRepo, { recursive: true });
			writeFileSync(join(fakeHome, '.config', 'harness', 'tracker.json'), JSON.stringify({ node: 'harbor-mbp-2' }));

			const gitEnv = {
				...process.env,
				GIT_AUTHOR_NAME: 'Test',
				GIT_AUTHOR_EMAIL: 'test@example.com',
				GIT_COMMITTER_NAME: 'Test',
				GIT_COMMITTER_EMAIL: 'test@example.com'
			};
			execFileSync('git', ['-C', remoteRepo, 'init', '--quiet'], { env: gitEnv });
			writeFileSync(join(remoteRepo, 'README.md'), 'released\n');
			execFileSync('git', ['-C', remoteRepo, 'add', 'README.md'], { env: gitEnv });
			execFileSync('git', ['-C', remoteRepo, 'commit', '-m', 'released', '--quiet'], { env: gitEnv });
			const releasedHead = execFileSync('git', ['-C', remoteRepo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

			// Create pinRepo as a clone of remoteRepo (shared base releasedHead), then add ONLY the plan commit on top
			execFileSync('git', ['clone', '--quiet', remoteRepo, pinRepo], { env: gitEnv });
			const planRel = 'output/build-plans/ActionButton/plan.json';
			const planBody = '{"schemaVersion":1,"name":"ActionButton"}\n';
			const planSha = createHash('sha256').update(planBody).digest('hex');
			mkdirSync(join(pinRepo, 'output', 'build-plans', 'ActionButton'), { recursive: true });
			writeFileSync(join(pinRepo, planRel), planBody);
			execFileSync('git', ['-C', pinRepo, 'add', planRel], { env: gitEnv });
			execFileSync('git', ['-C', pinRepo, 'commit', '-m', 'pin ActionButton', '--quiet'], { env: gitEnv });
			const planCommit = execFileSync('git', ['-C', pinRepo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
			const refsBefore = execFileSync('git', ['-C', pinRepo, 'show-ref'], { encoding: 'utf8' });

			const bundleRel = '.cache/harness-remote-builds/plan-123456abcdef.bundle';
			const bundleAbs = join(fakeHome, bundleRel);
			const planRef = `refs/harness/plans/${planCommit}`;
			const bundleInfo = createReadOnlyDeltaBundle({
				sourceRepo: pinRepo,
				targetCommit: planCommit,
				refName: planRef,
				remoteBaseCommits: [releasedHead],
				bundlePath: bundleAbs
			});
			expect(bundleInfo.prerequisites).toEqual([releasedHead]);
			// Source pin repo must remain 100% read-only (no new refs)
			expect(execFileSync('git', ['-C', pinRepo, 'show-ref'], { encoding: 'utf8' })).toBe(refsBefore);
			// Verify bundle contains ONLY the missing commit with releasedHead as prerequisite
			const headsOut = execFileSync('git', ['bundle', 'list-heads', bundleAbs], { encoding: 'utf8' }).trim();
			expect(headsOut).toBe(`${planCommit} ${planRef}`);
			const verifyBundleOut = execFileSync('git', ['-C', remoteRepo, 'bundle', 'verify', bundleAbs], {
				encoding: 'utf8'
			});
			expect(verifyBundleOut).toContain(releasedHead);

			// Bundle size cap (E_BUNDLE_TOO_LARGE) deletes oversized bundle
			const tinyBundle = join(dir, 'too-large.bundle');
			expect(() =>
				createReadOnlyDeltaBundle({
					sourceRepo: pinRepo,
					targetCommit: planCommit,
					refName: planRef,
					remoteBaseCommits: [releasedHead],
					bundlePath: tinyBundle,
					maxBundleBytes: 10
				})
			).toThrow(/E_BUNDLE_TOO_LARGE/);
			expect(existsSync(tinyBundle)).toBe(false);

			// Disconnected history (no shared prerequisite) refuses with E_NO_COMMON_BASE (never packs full history)
			const orphanRepo = join(dir, 'orphan');
			mkdirSync(orphanRepo, { recursive: true });
			execFileSync('git', ['-C', orphanRepo, 'init', '--quiet'], { env: gitEnv });
			writeFileSync(join(orphanRepo, 'x.txt'), 'orphan\n');
			execFileSync('git', ['-C', orphanRepo, 'add', 'x.txt'], { env: gitEnv });
			execFileSync('git', ['-C', orphanRepo, 'commit', '-m', 'orphan', '--quiet'], { env: gitEnv });
			const orphanCommit = execFileSync('git', ['-C', orphanRepo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
			expect(() =>
				createReadOnlyDeltaBundle({
					sourceRepo: orphanRepo,
					targetCommit: orphanCommit,
					refName: `refs/harness/plans/${orphanCommit}`,
					remoteBaseCommits: [releasedHead],
					bundlePath: join(dir, 'orphan.bundle')
				})
			).toThrow(/E_NO_COMMON_BASE/);

			const fetchCmd = buildRemotePlanFetchScript('harbor-mbp-2', '.cache/harness-remote-builds/repo', planCommit, bundleRel);
			execFileSync('/bin/sh', ['-c', fetchCmd], { env: { ...gitEnv, HOME: fakeHome } });
			expect(existsSync(join(fakeHome, bundleRel))).toBe(false);
			// Checkout HEAD must stay on releasedHead
			expect(execFileSync('git', ['-C', remoteRepo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()).toBe(releasedHead);

			const verifyCmd = buildRemotePlanVerifyScript('harbor-mbp-2', '.cache/harness-remote-builds/repo', {
				planCommit,
				planPath: planRel,
				planSha256: planSha
			});
			const verifyOut = execFileSync('/bin/sh', ['-c', verifyCmd], {
				env: { ...gitEnv, HOME: fakeHome },
				encoding: 'utf8'
			});
			expect(verifyOut).toContain('PLAN_COMMIT_PRESENT=1');
			expect(verifyOut).toContain(`PLAN_SHA=${planSha}`);

			// Missing planCommit everywhere -> E_PLAN_COMMIT_MISSING
			await expect(
				ensureRemotePlanCommit({
					host: 'harbor-mbp-2',
					runId: '4127',
					remoteRepoDir: '.cache/harness-remote-builds/repo',
					remoteBaseCommits: [releasedHead],
					pin: { planCommit: 'f'.repeat(40), planPath: planRel, planSha256: planSha },
					cwd: dir,
					pinSourceRepos: [dir],
					exec: async () => ({
						code: 0,
						stdout: Buffer.from('RAN_ON=harbor-mbp-2\nPLAN_COMMIT_PRESENT=0\n'),
						stderr: ''
					})
				})
			).rejects.toMatchObject({ code: 'E_PLAN_COMMIT_MISSING' });

			// Mismatched planSha256 -> E_PLAN_SHA_MISMATCH
			await expect(
				ensureRemotePlanCommit({
					host: 'harbor-mbp-2',
					runId: '4127',
					remoteRepoDir: '.cache/harness-remote-builds/repo',
					remoteBaseCommits: [releasedHead],
					pin: { planCommit, planPath: planRel, planSha256: '0'.repeat(64) },
					cwd: dir,
					pinSourceRepos: [pinRepo],
					exec: async () => ({
						code: 0,
						stdout: Buffer.from(`RAN_ON=harbor-mbp-2\nPLAN_COMMIT_PRESENT=1\nPLAN_SHA=${planSha}\n`),
						stderr: ''
					})
				})
			).rejects.toMatchObject({ code: 'E_PLAN_SHA_MISMATCH' });

			// --base receipt with mismatched planSha256 -> E_BASE_PLAN_SHA_MISMATCH before any remote call
			const outDir = join(dir, 'builds', 'ActionButton');
			mkdirSync(join(outDir, 'rejected', '5'), { recursive: true });
			writeFileSync(join(outDir, 'rejected', '5', 'bundle.json'), '{}');
			writeFileSync(join(outDir, 'run-receipt.json'), JSON.stringify({ planSha256: 'e'.repeat(64) }));
			await expect(
				smokeRemoteBuildHost({
					host: 'harbor-mbp-2',
					factoryName: 'UIBuildFactory',
					outDir,
					baseDir: 'rejected/5',
					expectedCommit: EXPECTED_COMMIT,
					inputs: { planCommit, planPath: planRel, planSha256: planSha },
					env: { TRACKER_RUN_ID: '4127' },
					exec: async () => ({ code: 0, stdout: Buffer.from(OK_PROBE_STDOUT), stderr: '' })
				})
			).rejects.toMatchObject({ code: 'E_BASE_PLAN_SHA_MISMATCH' });
		});
	});

	test('smoke status is refused as proof by receipt reader, accepted receipt chain, and preview packaging', async () => {
		await withTempDir('smoke-not-proof-', async (dir) => {
			// 1. Folder with only smoke-report.json (no run-receipt.json, no resume-state.json)
			const smokeOnlyDir = join(dir, 'smoke-only');
			mkdirSync(smokeOnlyDir, { recursive: true });
			writeFileSync(
				join(smokeOnlyDir, 'smoke-report.json'),
				JSON.stringify({ status: 'smoke', modelCalls: 0, steps: [] })
			);
			const onlyRes = resolveAcceptedReceiptCode(smokeOnlyDir);
			expect(onlyRes.ok).toBe(false);
			if (!onlyRes.ok) expect(onlyRes.code).toBe('SWEEP_SMOKE_NOT_PROOF');

			// 2. Folder with status="smoke" inside run-receipt.json is refused everywhere
			const fakeReceiptDir = join(dir, 'fake-smoke-receipt');
			mkdirSync(fakeReceiptDir, { recursive: true });
			const fakeReceiptPath = join(fakeReceiptDir, 'run-receipt.json');
			writeFileSync(
				fakeReceiptPath,
				JSON.stringify({
					name: 'UIBuildFactory',
					flow: 'build-approved-ui-page',
					status: 'smoke',
					modelCalls: 0,
					actions: [
						{
							stepId: 'run-module-unit-tests',
							action: 'module-tests:invoke',
							request: { part: JSON.stringify({ files: [{ path: 'src/a.svelte', content: '<div/>' }] }) }
						}
					]
				})
			);
			expect(() => readReceiptWithCorrection(fakeReceiptPath)).toThrow(/E_SMOKE_NOT_PROOF/);
			const chainRes = resolveAcceptedReceiptCode(fakeReceiptDir);
			expect(chainRes.ok).toBe(false);
			if (!chainRes.ok) expect(chainRes.code).toBe('SWEEP_SMOKE_NOT_PROOF');
			expect(() => parseVerifiedReceipt('ActionButton', fakeReceiptPath, '123456', true)).toThrow(
				/E_SMOKE_NOT_PROOF/
			);
		});
	});

	test('remoteBuildOptions produces identical options for --smoke and real --build-host runs except smoke: true', () => {
		const baseCli = {
			buildHost: 'harbor-mbp-2',
			out: 'output/ember/opus/builds/112345/ActionButton',
			model: 'gemini-4-hydrogen:medium',
			modelReason: 'MB2 offload while primary Mac is OOM',
			commit: EXPECTED_COMMIT,
			flow: 'build-approved-ui-page',
			plan: 'factories/UIBuildFactory/factory.json',
			steps: 'factories/UIBuildFactory/steps',
			findingsFile: 'findings.md',
			base: 'rejected/5',
			trackerItem: '292g3r',
			resume: true,
			from: 'code-part',
			budgetUsd: '2.5',
			input: ['page=ActionButton']
		};
		const realOpts = remoteBuildOptions(baseCli, 'UIBuildFactory', '/repo');
		const smokeOpts = remoteBuildOptions({ ...baseCli, smoke: true }, 'UIBuildFactory', '/repo');
		expect(realOpts.smoke).toBeUndefined();
		expect(smokeOpts.smoke).toBe(true);
		const { smoke: _smoke, ...smokeWithoutFlag } = smokeOpts;
		expect(smokeWithoutFlag).toEqual(realOpts);
		expect(smokeOpts.modelReason).toBe('MB2 offload while primary Mac is OOM');
		expect(smokeOpts.budgetUsd).toBe(2.5);
	});

	test('smoke with --base stages parent receipt structure and stops right before model call (or ready-for-test-part on 0 findings)', async () => {
		await withTempDir('smoke-base-parent-receipt-', async (dir) => {
			const planSha = '8469ccd0d608' + 'a'.repeat(52);
			const pinsDir = makeFakePinsDir(dir);

			// 1A. --base WITHOUT parent receipt: staged without receipt -> uiWiringResumeBase refuses planSha256
			const noReceiptOut = join(dir, 'no-receipt-run');
			mkdirSync(join(noReceiptOut, 'rejected', '5'), { recursive: true });
			writeFileSync(join(noReceiptOut, 'rejected', '5', 'Page.svelte'), '<div>hi</div>\n');
			const stagedNoReceipt = stageNonGitBuildInputs({
				factoryName: 'UIBuildFactory',
				cwd: dir,
				outDir: noReceiptOut,
				baseDir: 'rejected/5',
				env: { HARNESS_REUSABLE_PARTS_DIR: pinsDir }
			});
			try {
				const stagedBaseAbs = join(stagedNoReceipt.localStage, stagedNoReceipt.stagedBaseRel ?? 'base');
				expect(readPlanShaForBaseDir(stagedBaseAbs)).toBeUndefined();
				await expect(
					resolveResumeCodeBase({
						baseDir: stagedBaseAbs,
						expectedPlanSha256: planSha,
						validate: async () => []
					})
				).rejects.toThrow(/unable to verify planSha256/);
			} finally {
				rmSync(stagedNoReceipt.localStage, { recursive: true, force: true });
			}

			// 1B. --base WITH parent run-receipt.json: staged preserving rejected/5 + parent receipt -> uiWiringResumeBase passes unchanged
			const withReceiptOut = join(dir, 'with-receipt-run');
			mkdirSync(join(withReceiptOut, 'rejected', '5'), { recursive: true });
			writeFileSync(join(withReceiptOut, 'rejected', '5', 'Page.svelte'), '<div>hi</div>\n');
			writeFileSync(
				join(withReceiptOut, 'run-receipt.json'),
				JSON.stringify({ resumed: { verifiedHashes: { planSha256: planSha } } })
			);
			const stagedWithReceipt = stageNonGitBuildInputs({
				factoryName: 'UIBuildFactory',
				cwd: dir,
				outDir: withReceiptOut,
				baseDir: 'rejected/5',
				env: { HARNESS_REUSABLE_PARTS_DIR: pinsDir }
			});
			try {
				expect(stagedWithReceipt.stagedBaseRel).toBe('base/rejected/5');
				expect(existsSync(join(stagedWithReceipt.localStage, 'base', 'run-receipt.json'))).toBe(true);
				const stagedBaseAbs = join(stagedWithReceipt.localStage, stagedWithReceipt.stagedBaseRel!);
				expect(readPlanShaForBaseDir(stagedBaseAbs)).toBe(planSha);
				const resolved = await resolveResumeCodeBase({
					baseDir: stagedBaseAbs,
					expectedPlanSha256: planSha,
					validate: async () => []
				});
				expect(resolved?.origin).toBe('explicit-base');
				expect(resolved?.initialFindings).toBe(0);
			} finally {
				rmSync(stagedWithReceipt.localStage, { recursive: true, force: true });
			}

			// 2. Real runFactory with stopBeforeModel: true runs code-part pre-checks before stopping at deps.model
			const planPath = join(dir, 'factory.json');
			const stepsDir = join(dir, 'steps');
			mkdirSync(join(stepsDir, 'code-part'), { recursive: true });
			mkdirSync(join(stepsDir, 'test-part-and-eye-review'), { recursive: true });
			writeFileSync(
				planPath,
				JSON.stringify({
					name: 'SmokeTestFactory',
					flows: [{ name: 'main', steps: ['code-part', 'test-part-and-eye-review'] }],
					steps: [
						{
							id: 'code-part',
							kind: 'ai',
							inputs: ['baseValid', 'openFindings'],
							outputs: ['ui-part-code'],
							ai: { model: 'gpt-6-luna', effort: 'medium' }
						},
						{
							id: 'test-part-and-eye-review',
							kind: 'code',
							inputs: ['ui-part-code'],
							outputs: ['tested']
						}
					]
				})
			);
			writeFileSync(
				join(stepsDir, 'code-part', 'code-part.ts'),
				[
					'export async function executeCodePart(input: Record<string, unknown>, deps: { model: (req: { prompt: string; facts: Record<string, unknown> }) => Promise<unknown> }) {',
					'  if (!input.baseValid) throw new Error("Cannot use --base: unable to verify planSha256");',
					'  if (Number(input.openFindings ?? 0) === 0) return { "ui-part-code": "{}" };',
					'  await deps.model({ prompt: "fix findings", facts: {} });',
					'  return { "ui-part-code": "{}" };',
					'}'
				].join('\n')
			);
			writeFileSync(
				join(stepsDir, 'test-part-and-eye-review', 'test-part-and-eye-review.ts'),
				'export async function executeTestPartAndEyeReview() { return { tested: true }; }\n'
			);

			// 2A. Base check fails inside code-part -> smoke FAILS (not masked by early stop) and writes only smoke-report.json
			const failOut = join(dir, 'smoke-fail');
			const failRes = await runFactory('SmokeTestFactory', {
				root: dir,
				planPath,
				stepsDir,
				outDir: failOut,
				mock: true,
				stopBeforeModel: true,
				inputs: { baseValid: false, openFindings: 1 }
			});
			expect(failRes.status).toBe('failed');
			expect(failRes.stoppedAt).toBe('code-part');
			expect(failRes.modelCalls).toBe(0);
			expect(existsSync(join(failOut, 'smoke-report.json'))).toBe(true);
			expect(existsSync(join(failOut, 'run-receipt.json'))).toBe(false);
			expect(existsSync(join(failOut, 'resume-state.json'))).toBe(false);

			// 2B. Base check passes + 1 open finding -> stops RIGHT BEFORE deps.model with status="smoke", 0 model calls
			const modelStopOut = join(dir, 'smoke-model-stop');
			const modelStopRes = await runFactory('SmokeTestFactory', {
				root: dir,
				planPath,
				stepsDir,
				outDir: modelStopOut,
				mock: true,
				stopBeforeModel: true,
				inputs: { baseValid: true, openFindings: 1 }
			});
			expect(modelStopRes.status).toBe('smoke');
			expect(modelStopRes.modelCalls).toBe(0);
			expect(modelStopRes.smokeStop?.reason).toBe('would-call-model');
			expect(modelStopRes.smokeStop?.nextStep).toBe('code-part');
			expect(existsSync(join(modelStopOut, 'smoke-report.json'))).toBe(true);
			expect(existsSync(join(modelStopOut, 'run-receipt.json'))).toBe(false);

			// 2C. Base check passes + 0 open findings -> no model call needed -> proceeds to ready-for-test-part
			const zeroFindOut = join(dir, 'smoke-zero-findings');
			const zeroFindRes = await runFactory('SmokeTestFactory', {
				root: dir,
				planPath,
				stepsDir,
				outDir: zeroFindOut,
				mock: true,
				stopBeforeModel: true,
				inputs: { baseValid: true, openFindings: 0 }
			});
			expect(zeroFindRes.status).toBe('smoke');
			expect(zeroFindRes.modelCalls).toBe(0);
			expect(zeroFindRes.smokeStop?.reason).toBe('ready-for-test-part');
			expect(zeroFindRes.smokeStop?.nextStep).toBe('test-part-and-eye-review');
			expect(zeroFindRes.smokeStop?.passedSteps).toEqual(['code-part']);
			expect(existsSync(join(zeroFindOut, 'smoke-report.json'))).toBe(true);
			expect(existsSync(join(zeroFindOut, 'run-receipt.json'))).toBe(false);
		});
	});

	test('prepareUiBuildRunInputs fills defaults, prefers explicit values, refuses name conflict, and lists all missing fields at once', async () => {
		await withTempDir('ui-build-inputs-', async (dir) => {
			const pinPath = join(dir, 'ActionButton.input.json');
			writeFileSync(
				pinPath,
				JSON.stringify({
					approvedPlan: { name: 'ActionButton', kind: 'component' },
					from: EXPECTED_COMMIT,
					parts: ['ActionButton'],
					target: 'component',
					mode: 'create'
				})
			);

			// 1. Fills name from pin, item from --tracker-item, concurrency=1, mock=false (or true with --mock)
			const filled = prepareUiBuildRunInputs(
				'UIBuildFactory',
				{ inputs: pinPath, trackerItem: '292g3r' },
				{}
			);
			expect(filled.name).toBe('ActionButton');
			expect(filled.item).toBe('292g3r');
			expect(filled.concurrency).toBe(1);
			expect(filled.mock).toBe(false);

			const filledMock = prepareUiBuildRunInputs(
				'UIBuildFactory',
				{ inputs: pinPath, trackerItem: '292g3r', mock: true },
				{}
			);
			expect(filledMock.mock).toBe(true);

			// 2. Explicit values win (matching name allowed)
			const explicit = prepareUiBuildRunInputs(
				'UIBuildFactory',
				{
					inputs: pinPath,
					trackerItem: '292g3r',
					input: ['name=ActionButton', 'concurrency=3', 'item=explicit-99', 'mock=true']
				},
				{}
			);
			expect(explicit.name).toBe('ActionButton');
			expect(explicit.concurrency).toBe('3');
			expect(explicit.item).toBe('explicit-99');
			expect(explicit.mock).toBe(true);

			// 3. Contradiction between pin name and --input name is refused
			expect(() =>
				prepareUiBuildRunInputs(
					'UIBuildFactory',
					{ inputs: pinPath, trackerItem: '292g3r', input: ['name=OtherPart'] },
					{}
				)
			).toThrow(/Conflicting UIBuildFactory name.*ActionButton.*OtherPart/);

			// 4. Multiple missing inputs are reported together in one error (not one by one)
			let missingErr: (Error & { code?: string; missingInputs?: string[] }) | undefined;
			try {
				prepareUiBuildRunInputs('UIBuildFactory', {}, {});
			} catch (err) {
				missingErr = err as Error & { code?: string; missingInputs?: string[] };
			}
			expect(missingErr?.code).toBe('E_MISSING_BUILD_INPUTS');
			expect(missingErr?.missingInputs).toEqual(['name', 'from', 'parts', 'target', 'mode', 'item']);
			for (const field of ['name', 'from', 'parts', 'target', 'mode', 'item']) {
				expect(missingErr?.message).toContain(field);
			}
		});
	});

	test('build ui --build-host two-repo flow: prepares build/<item> on remote repo, blocks remote push, imports branch back to local repo, and supports --smoke', async () => {
		await withTempDir('two-repo-build-ui-', async (dir) => {
			const localRepo = join(dir, 'local-mac');
			const remoteRepo = join(dir, 'remote-mb2');
			mkdirSync(localRepo, { recursive: true });
			const gitEnv = {
				...process.env,
				GIT_AUTHOR_NAME: 'Test',
				GIT_AUTHOR_EMAIL: 'test@example.com',
				GIT_COMMITTER_NAME: 'Test',
				GIT_COMMITTER_EMAIL: 'test@example.com'
			};
			execFileSync('git', ['-C', localRepo, 'init', '--quiet'], { env: gitEnv });
			writeFileSync(join(localRepo, 'README.md'), 'base\n');
			execFileSync('git', ['-C', localRepo, 'add', 'README.md'], { env: gitEnv });
			execFileSync('git', ['-C', localRepo, 'commit', '-m', 'base', '--quiet'], { env: gitEnv });
			const baseCommit = execFileSync('git', ['-C', localRepo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

			const approvedPlan = {
				schemaVersion: 1,
				name: 'ActionButton',
				kind: 'component',
				parts: ['ActionButton'],
				sections: [
					{
						id: 'ActionButton',
						path: 'packages/reports/src/built/components/ActionButton.svelte',
						componentName: 'ActionButton',
						content: 'ActionButton primary and secondary action button component',
						sharedDependencies: []
					}
				],
				shared: []
			};
			const planRel = 'output/build-plans/ActionButton/run-1/plan.json';
			const planBytes = Buffer.from(JSON.stringify(approvedPlan, null, 2) + '\n', 'utf8');
			const planSha = createHash('sha256').update(planBytes).digest('hex');
			mkdirSync(join(localRepo, 'output', 'build-plans', 'ActionButton', 'run-1'), { recursive: true });
			writeFileSync(join(localRepo, planRel), planBytes);
			execFileSync('git', ['-C', localRepo, 'add', planRel], { env: gitEnv });
			execFileSync('git', ['-C', localRepo, 'commit', '-m', 'pin plan', '--quiet'], { env: gitEnv });
			const planCommit = execFileSync('git', ['-C', localRepo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

			// Clone localRepo -> remoteRepo (MB2 side)
			execFileSync('git', ['clone', '--quiet', localRepo, remoteRepo], { env: gitEnv });
			const item = 'item-fresh-1';
			const inputs: Record<string, unknown> = {
				item,
				trackerItem: item,
				name: 'ActionButton',
				from: planCommit,
				planCommit,
				planPath: planRel,
				planSha256: planSha,
				approvedPlan,
				parts: ['ActionButton'],
				target: 'component',
				mode: 'create',
				concurrency: 1,
				mock: false
			};

			// 1. Prepare initial live build/<item> receipt on remoteRepo using the SAME shared function
			await ensureInitialLiveBuildReceipt(remoteRepo, 'ActionButton', inputs);
			const remoteTip1 = execFileSync(
				'git',
				['-C', remoteRepo, 'show-ref', '--verify', '--hash', `refs/heads/build/${item}`],
				{ encoding: 'utf8' }
			).trim();
			expect(readBuildReceipt(remoteRepo, { item }).ok).toBe(true);

			// Calling again when build/<item> already exists leaves it untouched (never deletes silently)
			await ensureInitialLiveBuildReceipt(remoteRepo, 'ActionButton', inputs);
			const remoteTip2 = execFileSync(
				'git',
				['-C', remoteRepo, 'show-ref', '--verify', '--hash', `refs/heads/build/${item}`],
				{ encoding: 'utf8' }
			).trim();
			expect(remoteTip2).toBe(remoteTip1);

			// 2. With HARNESS_REMOTE_BUILD_NO_PUSH=1, gitPushAction verifies local ref and NEVER pushes to origin/localRepo
			const prevNoPush = process.env.HARNESS_REMOTE_BUILD_NO_PUSH;
			process.env.HARNESS_REMOTE_BUILD_NO_PUSH = '1';
			try {
				const pushRes = gitPushAction(remoteRepo, { branch: `build/${item}` });
				expect(pushRes.ok).toBe(true);
			} finally {
				if (prevNoPush === undefined) delete process.env.HARNESS_REMOTE_BUILD_NO_PUSH;
				else process.env.HARNESS_REMOTE_BUILD_NO_PUSH = prevNoPush;
			}
			// localRepo still does NOT have refs/heads/build/<item> (nothing was pushed)
			expect(() =>
				execFileSync('git', ['-C', localRepo, 'show-ref', '--verify', '--quiet', `refs/heads/build/${item}`])
			).toThrow();

			// 3. Export build-branch.bundle from remoteRepo and import back into localRepo
			const bundlePath = join(dir, 'build-branch.bundle');
			execFileSync('git', ['-C', remoteRepo, 'bundle', 'create', bundlePath, `refs/heads/build/${item}`, `^${baseCommit}`]);
			const imported = importRemoteBuildBranch(localRepo, bundlePath, item);
			expect(imported).toEqual({ branch: `build/${item}`, commit: remoteTip1, action: 'created' });
			expect(readBuildReceipt(localRepo, { item }).ok).toBe(true);

			// Re-importing same tip is a clean no-op
			expect(importRemoteBuildBranch(localRepo, bundlePath, item).action).toBe('unchanged');

			// Diverged local branch is refused with E_BUILD_BRANCH_DIVERGED (never overwritten)
			execFileSync('git', ['-C', localRepo, 'update-ref', `refs/heads/build/${item}`, baseCommit]);
			// baseCommit is an ancestor of remoteTip1 -> fast-forwards cleanly
			expect(importRemoteBuildBranch(localRepo, bundlePath, item).action).toBe('fast-forwarded');
			// Make an unrelated commit on localRepo's build/<item> -> diverged -> refused
			execFileSync('git', ['-C', localRepo, 'checkout', '--quiet', '-b', 'diverge-tmp', baseCommit], { env: gitEnv });
			writeFileSync(join(localRepo, 'diverge.txt'), 'conflict\n');
			execFileSync('git', ['-C', localRepo, 'add', 'diverge.txt'], { env: gitEnv });
			execFileSync('git', ['-C', localRepo, 'commit', '-m', 'diverge', '--quiet'], { env: gitEnv });
			const divergedSha = execFileSync('git', ['-C', localRepo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
			execFileSync('git', ['-C', localRepo, 'update-ref', `refs/heads/build/${item}`, divergedSha]);
			expect(() => importRemoteBuildBranch(localRepo, bundlePath, item)).toThrow(/E_BUILD_BRANCH_DIVERGED/);

			// 4. --smoke with prepareUiBuildBranch forwards --prepare-ui-branch and HARNESS_REMOTE_BUILD_NO_PUSH=1
			const pinsDir = makeFakePinsDir(dir);
			const seen: string[] = [];
			const smokeRes = await smokeRemoteBuildHost({
				host: 'harbor-mbp-2',
				factoryName: 'UIBuildFactory',
				outDir: join(dir, 'builds', 'ActionButton'),
				expectedCommit: EXPECTED_COMMIT,
				trackerItem: item,
				prepareUiBuildBranch: true,
				inputs: { page: 'ActionButton', item },
				env: { TRACKER_RUN_ID: '4127', HARNESS_REUSABLE_PARTS_DIR: pinsDir },
				exec: async (_p, args) => {
					const joined = args.join(' ');
					seen.push(joined);
					if (joined.includes('AGY_SIGNED_IN=')) {
						return { code: 0, stdout: Buffer.from(OK_PROBE_STDOUT), stderr: '' };
					}
					if (joined.includes('--smoke')) {
						return {
							code: 0,
							stdout: Buffer.from(
								JSON.stringify({
									status: 'smoke',
									steps: [{ stepId: 'validate-build-request', status: 'passed' }],
									smokeStop: {
										reason: 'would-call-model',
										nextStep: 'code-part',
										message: 'would now call the model for code-part',
										passedSteps: ['validate-build-request']
									}
								})
							),
							stderr: ''
						};
					}
					return { code: 0, stdout: Buffer.from(''), stderr: '' };
				}
			});
			expect(smokeRes.ok).toBe(true);
			expect(smokeRes.status).toBe('smoke');
			expect(
				seen.some(
					(s) => s.includes('--prepare-ui-branch') && s.includes('HARNESS_REMOTE_BUILD_NO_PUSH=1')
				)
			).toBe(true);
		});
	});

	test('buildRemoteBranchExportLines never falls back to full history and reports E_BUILD_BRANCH_EXPORT on delta failure or >60MB', async () => {
		await withTempDir('branch-export-no-fallback-', async (dir) => {
			const fakeHome = join(dir, 'home');
			const workRepo = join(fakeHome, 'repo');
			const remoteRunDir = '.cache/harness-remote-builds/build-111111111111-222222222222';
			const outDir = join(fakeHome, remoteRunDir, 'out');
			mkdirSync(workRepo, { recursive: true });
			mkdirSync(outDir, { recursive: true });
			const gitEnv = {
				...process.env,
				HOME: fakeHome,
				WORK_REPO: workRepo,
				GIT_AUTHOR_NAME: 'Test',
				GIT_AUTHOR_EMAIL: 'test@example.com',
				GIT_COMMITTER_NAME: 'Test',
				GIT_COMMITTER_EMAIL: 'test@example.com'
			};
			execFileSync('git', ['-C', workRepo, 'init', '--quiet'], { env: gitEnv });
			writeFileSync(join(workRepo, 'a.txt'), 'v1\n');
			execFileSync('git', ['-C', workRepo, 'add', 'a.txt'], { env: gitEnv });
			execFileSync('git', ['-C', workRepo, 'commit', '-m', 'v1', '--quiet'], { env: gitEnv });
			const c1 = execFileSync('git', ['-C', workRepo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
			execFileSync('git', ['-C', workRepo, 'update-ref', 'refs/heads/build/it-1', c1]);

			// 1. Delta fails (empty delta: build/it-1 == expectedCommit) -> E_BUILD_BRANCH_EXPORT, NO bundle created
			const emptyLines = buildRemoteBranchExportLines(remoteRunDir, 'it-1', c1);
			expect(emptyLines.join('\n')).not.toContain('||');
			execFileSync('/bin/bash', ['-c', emptyLines.join('\n')], { env: gitEnv });
			expect(existsSync(join(outDir, 'build-branch.bundle'))).toBe(false);
			expect(readFileSync(join(outDir, 'build-branch.export-error.txt'), 'utf8')).toContain(
				'E_BUILD_BRANCH_EXPORT: delta bundle failed'
			);

			// 2. Bundle above maxBytes limit -> E_BUILD_BRANCH_EXPORT, NO bundle created
			writeFileSync(join(workRepo, 'b.txt'), 'v2\n');
			execFileSync('git', ['-C', workRepo, 'add', 'b.txt'], { env: gitEnv });
			execFileSync('git', ['-C', workRepo, 'commit', '-m', 'v2', '--quiet'], { env: gitEnv });
			const c2 = execFileSync('git', ['-C', workRepo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
			execFileSync('git', ['-C', workRepo, 'update-ref', 'refs/heads/build/it-1', c2]);
			const oversizeLines = buildRemoteBranchExportLines(remoteRunDir, 'it-1', c1, 10);
			execFileSync('/bin/bash', ['-c', oversizeLines.join('\n')], { env: gitEnv });
			expect(existsSync(join(outDir, 'build-branch.bundle'))).toBe(false);
			expect(readFileSync(join(outDir, 'build-branch.export-error.txt'), 'utf8')).toContain(
				'E_BUILD_BRANCH_EXPORT: bundle size'
			);
		});
	});

	test('two concurrent MB2 builds run side by side for distinct items while same-item lock refuses collision and git-ops lock serializes fetch', async () => {
		expect(resolveRemoteBuildConcurrency(undefined, {})).toBe(2);
		expect(resolveRemoteBuildConcurrency(undefined, { HARNESS_REMOTE_BUILD_CONCURRENCY: '1' })).toBe(1);
		expect(
			buildRemotePlanFetchScript('harbor-mbp-2', '.cache/harness-remote-builds/repo', EXPECTED_COMMIT, '.cache/harness-remote-builds/plan-a.bundle')
		).toContain('acquire_git_lock');

		await withTempDir('two-builds-side-by-side-', async (dir) => {
			const limiterDir = join(dir, 'limiter');
			const poolDir = join(dir, 'pool');
			const pinsDir = makeFakePinsDir(dir);
			let active = 0;
			let maxActive = 0;
			let releaseBoth!: () => void;
			const bothEntered = new Promise<void>((resolveReady) => {
				releaseBoth = resolveReady;
			});

			const makeExec = (outRoot: string): RemoteBuildHostExec => async (_program, args) => {
				const joined = args.join(' ');
				if (joined.includes('AGY_SIGNED_IN=')) {
					return { code: 0, stdout: Buffer.from(OK_PROBE_STDOUT), stderr: '' };
				}
				if (joined.includes('build run-factory')) {
					active += 1;
					if (active > maxActive) maxActive = active;
					if (active === 2) releaseBoth();
					await Promise.race([bothEntered, new Promise((r) => setTimeout(r, 400))]);
					active -= 1;
					return { code: 0, stdout: Buffer.from('{}'), stderr: '' };
				}
				if (args.includes('rsync') && args[args.length - 2]?.startsWith('harbor-mbp-2:')) {
					const dest = args[args.length - 1];
					mkdirSync(dest, { recursive: true });
					writeFileSync(join(dest, '.ran-on'), 'harbor-mbp-2\n');
					writeFileSync(
						join(dest, 'run-receipt.json'),
						JSON.stringify({
							name: 'UIBuildFactory',
							flow: 'build-approved-ui-page',
							mode: 'live',
							status: 'passed',
							steps: [],
							costUsd: 0,
							paidCalls: 0,
							modelCalls: 1,
							actions: [],
							receiptPath: join(outRoot, 'run-receipt.json')
						})
					);
				}
				return { code: 0, stdout: Buffer.from(''), stderr: '' };
			};

			const outA = join(dir, 'builds', 'PartA');
			const outB = join(dir, 'builds', 'PartB');
			const [resA, resB] = await Promise.all([
				runFactoryOnBuildHost({
					host: 'harbor-mbp-2',
					factoryName: 'UIBuildFactory',
					outDir: outA,
					model: 'gemini-4-hydrogen:medium',
					expectedCommit: EXPECTED_COMMIT,
					trackerItem: 'item-a',
					env: { TRACKER_RUN_ID: '4127', HARNESS_REUSABLE_PARTS_DIR: pinsDir },
					exec: makeExec(outA),
					quotaCheck: async () => ({ allowed: true, reason: 'ok', weeklyPercent: 40, fiveHourPercent: 90 }),
					limiterOverrides: { stateDir: limiterDir, totalMaxConcurrency: 4 },
					poolStateDir: poolDir
				}),
				runFactoryOnBuildHost({
					host: 'harbor-mbp-2',
					factoryName: 'UIBuildFactory',
					outDir: outB,
					model: 'gemini-4-hydrogen:medium',
					expectedCommit: EXPECTED_COMMIT,
					trackerItem: 'item-b',
					env: { TRACKER_RUN_ID: '4127', HARNESS_REUSABLE_PARTS_DIR: pinsDir },
					exec: makeExec(outB),
					quotaCheck: async () => ({ allowed: true, reason: 'ok', weeklyPercent: 40, fiveHourPercent: 90 }),
					limiterOverrides: { stateDir: limiterDir, totalMaxConcurrency: 4 },
					poolStateDir: poolDir
				})
			]);
			expect(maxActive).toBe(2);
			expect(resA.status).toBe('passed');
			expect(resB.status).toBe('passed');
			const poolAfter = JSON.parse(readFileSync(join(poolDir, 'slots.json'), 'utf8')) as { slots: unknown[] };
			expect(poolAfter.slots).toHaveLength(0);

			// Per-item lock refuses a live duplicate build for the SAME item and recovers stale dead-PID lock
			const fakeHome = join(dir, 'fake-home');
			const lockDir = join(fakeHome, '.cache', 'harness-remote-builds', '.item-item-a.lock');
			mkdirSync(lockDir, { recursive: true });
			writeFileSync(join(lockDir, 'pid'), `${process.pid}\n`);
			let dupErr = '';
			try {
				execFileSync('/bin/bash', ['-c', buildRemoteItemLockLines('item-a', 'build-run-2').join('\n')], {
					env: { ...process.env, HOME: fakeHome },
					stdio: 'pipe'
				});
			} catch (err) {
				dupErr = String((err as { stderr?: Buffer }).stderr ?? '');
			}
			expect(dupErr).toContain('E_ITEM_ALREADY_BUILDING');

			// Dead PID stale lock is recovered cleanly
			writeFileSync(join(lockDir, 'pid'), '999999\n');
			execFileSync('/bin/bash', ['-c', buildRemoteItemLockLines('item-a', 'build-run-3').join('\n')], {
				env: { ...process.env, HOME: fakeHome },
				stdio: 'pipe'
			});
			expect(readFileSync(join(lockDir, 'run-id'), 'utf8').trim()).toBe('build-run-3');
		});
	});
});
