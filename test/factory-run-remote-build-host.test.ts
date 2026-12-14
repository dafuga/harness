import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
	probeRemoteBuildHost,
	runFactoryOnBuildHost
} from '../src/commands/development-tooling/factory-command/factoryRunRemoteBuildHost';
import type { RemoteBuildHostExec } from '../src/commands/development-tooling/factory-command/factoryRunRemoteBuildHost.types';
import {
	assertNoSecretFilesInDir,
	assertSafeRemoteBuildRunFolder,
	buildSafeRemoteBuildCleanupCmd,
	buildSafeRemoteBuildRsyncArgv
} from '../src/commands/development-tooling/factory-command/factoryRunRemoteBuildHostSafety';
import { withTempDir } from './support/temporary';

const OK_PROBE_STDOUT = [
	'AGY_SIGNED_IN=1',
	'LOAD=4.80 5.10 5.25',
	'CORES=10',
	'FREE_DISK_GB=210.5',
	'BUN=1.2.18',
	'SLOT_EXISTS=1',
	'SLOT_ENTRIES=0',
	'REPO_HEAD=c5dbdf5'
].join('\n');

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
			repoHead: 'c5dbdf5'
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
					env: { TRACKER_RUN_ID: '4127' },
					exec,
					quotaCheck: async () => ({ allowed: true, reason: 'ok', weeklyPercent: 50, fiveHourPercent: 80 }),
					limiterOverrides: { stateDir: join(dir, 'muse-limiter'), totalMaxConcurrency: 4 },
					poolStateDir: join(dir, 'pool')
				})
			).rejects.toMatchObject({ code: 'E_BUILD_HOST_OVERLOADED' });
		});
	});

	test('counts in shared limiter, copies results into builds/, stamps host+model, and keeps fake-home siblings intact', async () => {
		await withTempDir('remote-build-e2e-', async (dir) => {
			const limiterDir = join(dir, 'muse-limiter');
			const poolDir = join(dir, 'pool');
			const outDir = join(dir, 'builds', 'Vault');
			let slotsDuringRun = 0;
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
					const state = JSON.parse(readFileSync(join(limiterDir, 'state.json'), 'utf8')) as {
						slots: unknown[];
					};
					slotsDuringRun = state.slots.length;
					return { code: 0, stdout: Buffer.from('{}'), stderr: '' };
				}
				if (args.includes('rsync') && joined.includes('/out/')) {
					mkdirSync(outDir, { recursive: true });
					writeFileSync(
						join(outDir, 'run-receipt.json'),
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
				model: 'gemini-4-hydrogen:medium',
				modelReason: 'overflow to MB2',
				inputs: { page: 'Vault' },
				env: { TRACKER_RUN_ID: '4127' },
				exec,
				quotaCheck: async () => ({ allowed: true, reason: 'ok', weeklyPercent: 40, fiveHourPercent: 90 }),
				limiterOverrides: { stateDir: limiterDir, totalMaxConcurrency: 4 },
				poolStateDir: poolDir
			});

			expect(slotsDuringRun).toBe(1);
			const afterState = JSON.parse(readFileSync(join(limiterDir, 'state.json'), 'utf8')) as {
				slots: unknown[];
			};
			expect(afterState.slots.length).toBe(0);
			expect(receipt.buildHost).toBe('harbor-mbp-2');
			expect(receipt.model).toBe('gemini-4-hydrogen:medium');
			expect(receipt.receiptPath).toBe(join(outDir, 'run-receipt.json'));
			expect(calls.some((a) => a.includes('rsync'))).toBe(true);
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
});
