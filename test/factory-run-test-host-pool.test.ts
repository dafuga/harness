import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { PNG } from 'pngjs';
import {
	assertNonRootSshUser,
	compareHostCaptureDirs,
	DEFAULT_COMPARE_PARTS
} from '../scripts/compare-ui-render-hosts';
import {
	acquireTestHostSlot,
	isTestHostUnreachableError,
	pickHostByFreePlaces,
	runWithTestHostFailover
} from '../src/commands/development-tooling/factory-command/factoryRunTestHostPool';
import type { TestHostEntry } from '../src/commands/development-tooling/factory-command/factoryRunTestHostPool.types';
import {
	DEFAULT_HOST_PLACES,
	resolveTestHostPool
} from '../src/commands/development-tooling/factory-command/factoryRunTestHostPoolConfig';
import { runUiPartOverTransport } from '../src/commands/development-tooling/factory-command/factoryRunUiPartLocalRunner';
import {
	buildSingleSshSpec,
	createSingleSshTrackerRunner
} from '../src/commands/development-tooling/factory-command/factoryRunUiPartSingleSsh';
import { createTrackerUiPartRunner } from '../src/commands/development-tooling/factory-command/factoryRunUiPartTrackerRunner';
import {
	assertSafeRemoteStagePath,
	buildSafeRemoteCleanupCommand,
	disposeUiPartStage,
	stageUiPartBundle,
	UI_PART_DEFAULT_PLAN_BARE_REPO_DIR
} from '../src/commands/development-tooling/factory-command/factoryRunUiPartTransportPlan';
import {
	checkShotBoundMeta,
	verifyUiPartReturnedProof
} from '../src/commands/development-tooling/factory-command/factoryRunUiPartTransportProof';
import { extractPriorEyeReviewCoverage } from '../src/commands/development-tooling/factory-command/factoryRunUiStateJudgePlan';
import { transportFixture } from './support/uiPartTransportFixture';
import { withTempDir } from './support/temporary';

const TWO_HOSTS: TestHostEntry[] = [
	{ host: 'harbor-mbp-2', places: 3, capabilities: ['render', 'headless'], useTrackerLease: true },
	{
		host: 'dcnuc3',
		places: 2,
		capabilities: ['render', 'headless'],
		sshConfig: '/tmp/fake-nuc.conf',
		runAsUser: 'harness',
		remoteRepoDir: 'projects/harness',
		useTrackerLease: true,
		released: true
	}
];

describe('test host pool distribution', () => {
	test('defaults MB2 to 1 place and dcnuc3 to 0 places and never picks dcnuc3 without explicit release', async () => {
		expect(DEFAULT_HOST_PLACES).toEqual({ 'harbor-mbp-2': 1, dcnuc3: 0 });
		// Even when dcnuc3 is in the host list with places, it is never chosen without explicit release
		const unapprovedCsv = resolveTestHostPool({
			env: { HARNESS_TEST_HOSTS: 'harbor-mbp-2:1,dcnuc3:2' }
		});
		expect(unapprovedCsv.map((h) => [h.host, h.places])).toEqual([['harbor-mbp-2', 1]]);

		// Explicit release enables dcnuc3 with configured places
		const releasedCsv = resolveTestHostPool({
			env: { HARNESS_TEST_HOSTS: 'harbor-mbp-2:3,dcnuc3:2', HARNESS_ALLOW_NUC_TEST_HOST: '1' }
		});
		expect(releasedCsv.map((h) => [h.host, h.places])).toEqual([
			['harbor-mbp-2', 3],
			['dcnuc3', 2]
		]);

		// Without release, failover on MB2 outage MUST NOT contact dcnuc3 even when dcnuc3 is in hosts
		const contacted: string[] = [];
		await withTempDir('host-pool-nuc-blocked-', async (stateDir) => {
			await expect(
				runWithTestHostFailover(
					{
						hosts: [
							{ host: 'harbor-mbp-2', places: 1, capabilities: ['render', 'headless'] },
							{ host: 'dcnuc3', places: 2, capabilities: ['render', 'headless'] }
						],
						stateDir,
						pollMs: 5,
						maxWaitMs: 500
					},
					async (lease) => {
						contacted.push(lease.host);
						throw Object.assign(new Error('ssh drop'), { exitCode: 255 });
					}
				)
			).rejects.toThrow(/ssh drop/);
		});
		expect(contacted).toEqual(['harbor-mbp-2']);
		expect(contacted).not.toContain('dcnuc3');

		const headlessOnly = resolveTestHostPool({
			hosts: [
				{ host: 'harbor-mbp-2', places: 3, capabilities: ['render', 'headless'] },
				{ host: 'dcnuc3', places: 2, capabilities: ['headless'], released: true }
			],
			capability: 'render'
		});
		expect(headlessOnly.map((h) => h.host)).toEqual(['harbor-mbp-2']);
	});

	test('picks host by free places, enforces per-host caps, and waits until a place frees', async () => {
		await withTempDir('host-pool-slots-', async (stateDir) => {
			const leases: Array<Awaited<ReturnType<typeof acquireTestHostSlot>>> = [];
			for (let i = 0; i < 5; i++) {
				leases.push(
					await acquireTestHostSlot({
						hosts: TWO_HOSTS,
						stateDir,
						pollMs: 5,
						maxWaitMs: 500
					})
				);
			}
			const mb2Count = leases.filter((l) => l.host === 'harbor-mbp-2').length;
			const nucCount = leases.filter((l) => l.host === 'dcnuc3').length;
			expect(mb2Count).toBe(3);
			expect(nucCount).toBe(2);
			expect(leases[0].host).toBe('harbor-mbp-2');
			expect(leases[1].host).toBe('dcnuc3');

			// 6th waits until one lease releases
			setTimeout(() => void leases[1].release(), 20);
			const sixth = await acquireTestHostSlot({
				hosts: TWO_HOSTS,
				stateDir,
				pollMs: 5,
				maxWaitMs: 500
			});
			expect(sixth.host).toBe('dcnuc3');
			await sixth.release();
			for (const l of leases) await l.release();
		});
	});

	test('falls back to the other computer when one does not answer, but propagates non-transport failures', async () => {
		await withTempDir('host-pool-failover-', async (stateDir) => {
			const outcome = await runWithTestHostFailover(
				{ hosts: TWO_HOSTS, stateDir, pollMs: 5, maxWaitMs: 500 },
				async (lease) => {
					if (lease.host === 'harbor-mbp-2') {
						throw Object.assign(new Error('Transport step failed: run-remote'), {
							exitCode: 255,
							stderr: 'ssh: connect to host harbor-mbp-2: Operation timed out'
						});
					}
					return { ok: true, computer: lease.host };
				}
			);
			expect(outcome.host).toBe('dcnuc3');
			expect(outcome.triedHosts).toEqual(['harbor-mbp-2', 'dcnuc3']);
			expect(outcome.result).toEqual({ ok: true, computer: 'dcnuc3' });

			// Non-connection error must NOT fail over
			const tried: string[] = [];
			await expect(
				runWithTestHostFailover(
					{ hosts: TWO_HOSTS, stateDir, pollMs: 5, maxWaitMs: 500 },
					async (lease) => {
						tried.push(lease.host);
						throw new Error('Eye review visual failure: button clipped');
					}
				)
			).rejects.toThrow(/Eye review visual failure/);
			expect(tried).toEqual(['harbor-mbp-2']);
		});
	});

	test('never reuses the same remote or local folder for two runs and builds NUC SSH + runuser argv', () => {
		const input = transportFixture();
		const a = stageUiPartBundle(input, { host: 'dcnuc3', sshConfig: '/tmp/nuc.conf', runAsUser: 'harness' });
		const b = stageUiPartBundle(input, { host: 'dcnuc3', sshConfig: '/tmp/nuc.conf', runAsUser: 'harness' });
		try {
			expect(a.stageDir).not.toBe(b.stageDir);
			const specA = buildSingleSshSpec(a.plan, {
				commandCommit: 'a'.repeat(40),
				sshConfig: '/tmp/nuc.conf',
				runAsUser: 'harness'
			});
			const specB = buildSingleSshSpec(b.plan, {
				commandCommit: 'a'.repeat(40),
				sshConfig: '/tmp/nuc.conf',
				runAsUser: 'harness'
			});
			expect(specA.stage).not.toBe(specB.stage);
			expect(specA.argv.slice(0, 8)).toEqual([
				'tracker',
				'host-work',
				'ssh',
				'dcnuc3',
				'--',
				'ssh',
				'-F',
				'/tmp/nuc.conf'
			]);
			expect(specA.argv.at(-1)).toContain('/usr/sbin/runuser -u harness -- /bin/bash -c ');
			expect(specA.remoteScript).toContain('if ! mkdir "$STAGE_DIR" 2>/dev/null; then');
			expect(specA.remoteScript).toContain('sha256sum');
			expect(specA.remoteScript).toContain('shasum -a 256');
		} finally {
			disposeUiPartStage(a.stageDir);
			disposeUiPartStage(b.stageDir);
		}
	});

	test('single-SSH and legacy tracker runners wait and retry on tracker unavailability', async () => {
		let calls = 0;
		const waits: number[] = [];
		const single = createSingleSshTrackerRunner({
			env: { TRACKER_RUN_ID: '77' },
			retryDelaysMs: [5, 10],
			sshRetryDelaysMs: [],
			sleep: async (ms) => {
				waits.push(ms);
			},
			command: async () => {
				calls += 1;
				if (calls < 3) {
					return { code: 1, stdout: Buffer.from(''), stderr: 'tracker: native service unavailable' };
				}
				return { code: 0, stdout: Buffer.from('ok'), stderr: '' };
			}
		});
		const res = await single(
			['tracker', 'host-work', 'ssh', 'harbor-mbp-2', '--', 'ssh', 'harbor-mbp-2', 'true'],
			Buffer.alloc(0)
		);
		expect(res.exitCode).toBe(0);
		expect(calls).toBe(3);
		expect(waits).toEqual([5, 10]);

		// Legacy runner also retries tracker outage on run-remote
		let legacyCalls = 0;
		const legacyWaits: number[] = [];
		const legacy = createTrackerUiPartRunner({
			host: 'dcnuc3',
			env: { TRACKER_RUN_ID: '77' },
			retryDelaysMs: [7],
			sshRetryDelaysMs: [],
			sleep: async (ms) => {
				legacyWaits.push(ms);
			},
			command: async () => {
				legacyCalls += 1;
				if (legacyCalls === 1) {
					return { code: 1, stdout: Buffer.from(''), stderr: 'tracker: native service unavailable' };
				}
				return { code: 0, stdout: Buffer.from('passed'), stderr: '' };
			}
		});
		const legacyRes = await legacy([
			'tracker',
			'host-work',
			'ssh',
			'dcnuc3',
			'--',
			'ssh',
			'dcnuc3',
			'bun src/commands/development-tooling/factory-command/factoryRunUiPartRemote.ts'
		]);
		expect(legacyRes.exitCode).toBe(0);
		expect(legacyCalls).toBe(2);
		expect(legacyWaits).toEqual([7]);
	});

	test('runUiPartOverTransport records the winning host in the returned result after failover', async () => {
		await withTempDir('host-pool-e2e-', async (dir) => {
			const stateDir = join(dir, 'pool');
			const outDir = join(dir, 'out');
			const input = transportFixture();
			const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 1]);
			const pngSha = createHash('sha256').update(png).digest('hex');

			const singleSshRunner = async (argv: string[], stdin: Buffer) => {
				const host = argv[3];
				if (host === 'harbor-mbp-2') {
					return {
						exitCode: 255,
						stdout: Buffer.alloc(0),
						stderr: 'ssh: connect to host harbor-mbp-2: Connection refused'
					};
				}
				const work = mkdtempSync(join(tmpdir(), 'fake-nuc-out-'));
				try {
					const inTar = join(work, 'in.tar');
					writeFileSync(inTar, stdin);
					execFileSync('tar', ['-xf', inTar, '-C', work]);
					const manifest = JSON.parse(readFileSync(join(work, 'manifest.json'), 'utf8')) as {
						part: string;
						target: string;
						planSha256: string;
						codeSha256: string;
						rowSha256: string;
					};
					const outStage = join(work, 'out');
					mkdirSync(join(outStage, 'shots'), { recursive: true });
					writeFileSync(join(outStage, 'shots', 'desktop.png'), png);
					writeFileSync(
						join(outStage, 'result.json'),
						JSON.stringify({
							ok: true,
							passed: true,
							part: manifest.part,
							target: manifest.target,
							planSha256: manifest.planSha256,
							codeSha256: manifest.codeSha256,
							rowSha256: manifest.rowSha256,
							screenshots: [
								{
									path: 'shots/desktop.png',
									width: 1440,
									height: 900,
									sha256: pngSha,
									capturedHost: host
								}
							]
						})
					);
					const outTar = join(work, 'out.tar');
					execFileSync('tar', ['-cf', outTar, '-C', outStage, '.']);
					const tarBuf = readFileSync(outTar);
					const tarSha = createHash('sha256').update(tarBuf).digest('hex');
					const header = Buffer.from(
						`HARNESS_OUT_TAR bytes=${tarBuf.byteLength} sha256=${tarSha}\n`,
						'utf8'
					);
					return { exitCode: 0, stdout: Buffer.concat([header, tarBuf]), stderr: '' };
				} finally {
					rmSync(work, { recursive: true, force: true });
				}
			};

			const res = await runUiPartOverTransport(input, {
				outDir,
				commandCommit: 'b'.repeat(40),
				singleSshRunner,
				hostPool: { hosts: TWO_HOSTS, stateDir, pollMs: 5, maxWaitMs: 500 },
				env: { VITEST: 'true', TRACKER_RUN_ID: '99' }
			});
			expect(res.ok).toBe(true);
			expect(res.host).toBe('dcnuc3');
			expect(res.testHost).toBe('dcnuc3');
			expect(res.triedHosts).toEqual(['harbor-mbp-2', 'dcnuc3']);
			expect(isTestHostUnreachableError(Object.assign(new Error('drop'), { exitCode: 255 }))).toBe(true);
			expect(pickHostByFreePlaces(TWO_HOSTS, [])?.host).toBe('harbor-mbp-2');
		});
	});

	test('runAsUser never emits root scp/rsync and switches receive-pack to the target user', async () => {
		const input = transportFixture();
		const staged = stageUiPartBundle(input, {
			host: 'dcnuc3',
			sshConfig: '/tmp/nuc.conf',
			runAsUser: 'harness'
		});
		try {
			for (const step of staged.plan.steps) {
				expect(step.argv).not.toContain('scp');
				expect(step.argv).not.toContain('rsync');
			}
			const push = staged.plan.steps.find((s) => s.id === 'push-plan-commit')!.argv;
			expect(push.some((a) => a.startsWith('--receive-pack=/usr/sbin/runuser -u harness -- ') && a.includes('git init --bare'))).toBe(true);
			expect(push).toContain(`dcnuc3:/home/harness/${UI_PART_DEFAULT_PLAN_BARE_REPO_DIR}`);
			expect(push).not.toContain('dcnuc3:/home/harness/projects/harness');
			const spec = buildSingleSshSpec(staged.plan, {
				commandCommit: 'c'.repeat(40),
				sshConfig: '/tmp/nuc.conf',
				runAsUser: 'harness'
			});
			expect(spec.remoteScript).toContain(`PLAN_REPO="$HOME/${UI_PART_DEFAULT_PLAN_BARE_REPO_DIR}"`);
			expect(spec.remoteScript).toContain('export GIT_ALTERNATE_OBJECT_DIRECTORIES="$PLAN_REPO/objects"');
		} finally {
			disposeUiPartStage(staged.stageDir);
		}
		await withTempDir('host-pool-no-legacy-root-', async (dir) => {
			await expect(
				runUiPartOverTransport(input, {
					outDir: join(dir, 'out'),
					hostPool: {
						hosts: [TWO_HOSTS[1]],
						stateDir: join(dir, 'pool'),
						pollMs: 5,
						maxWaitMs: 500
					},
					env: { VITEST: 'true', TRACKER_RUN_ID: '99' }
				})
			).rejects.toThrow(/Legacy multi-SSH \(scp\/rsync\) is refused when runAsUser is set/);
		});
	});

	test('cleanup guard refuses empty or odd folder names and preserves planted siblings in fake home', async () => {
		const badFolders = [
			'',
			'.',
			'..',
			'/',
			'.cache/harness-ui-part-transport',
			'.cache/harness-ui-part-transport/',
			'.cache/harness-ui-part-transport/part-deadbeef/../other',
			'.cache/harness-ui-part-transport/part-1234567890ab; rm -rf /',
			'/tmp/part-1234567890ab',
			'part-1234567890ab'
		];
		for (const bad of badFolders) {
			expect(() => assertSafeRemoteStagePath(bad)).toThrow(/Remote stage path refused/);
			expect(() =>
				buildSafeRemoteCleanupCommand(bad, 'projects/harness', 'refs/harness/ui-plans/part-1234567890ab')
			).toThrow(/Remote stage path refused/);
		}

		await withTempDir('fake-home-safety-', async (fakeHome) => {
			const stageParent = join(fakeHome, '.cache', 'harness-ui-part-transport');
			const runFolder = '.cache/harness-ui-part-transport/part-1234567890ab-abcdef123456';
			const runAbs = join(fakeHome, runFolder);
			const siblingRun = join(stageParent, 'part-ffffffffffff-999999999999');
			const fakeRepo = join(fakeHome, 'projects', 'harness');
			mkdirSync(join(fakeHome, '.ssh'), { recursive: true });
			mkdirSync(siblingRun, { recursive: true });
			mkdirSync(join(runAbs, 'out'), { recursive: true });
			mkdirSync(fakeRepo, { recursive: true });
			writeFileSync(join(fakeHome, 'sibling-root.txt'), 'keep-root\n');
			writeFileSync(join(fakeHome, '.ssh', 'keep_key'), 'keep-key\n');
			writeFileSync(join(stageParent, 'sibling.txt'), 'keep-cache-sibling\n');
			writeFileSync(join(siblingRun, 'keep.txt'), 'keep-other-run\n');
			writeFileSync(join(runAbs, 'out', 'result.json'), '{"ok":true}\n');

			const dryRun = execFileSync(
				'rsync',
				['-n', '-i', '-rt', join(runAbs, 'out') + '/', join(fakeHome, 'returned-dry') + '/'],
				{ encoding: 'utf8' }
			);
			expect(dryRun).toContain('result.json');
			expect(dryRun).not.toContain('*deleting');

			const cleanupCmd = buildSafeRemoteCleanupCommand(
				runFolder,
				'projects/harness',
				'refs/harness/ui-plans/part-1234567890ab-abcdef123456'
			);
			execFileSync('/bin/bash', ['-c', cleanupCmd], { env: { ...process.env, HOME: fakeHome } });

			expect(readFileSync(join(fakeHome, 'sibling-root.txt'), 'utf8')).toBe('keep-root\n');
			expect(readFileSync(join(fakeHome, '.ssh', 'keep_key'), 'utf8')).toBe('keep-key\n');
			expect(readFileSync(join(stageParent, 'sibling.txt'), 'utf8')).toBe('keep-cache-sibling\n');
			expect(readFileSync(join(siblingRun, 'keep.txt'), 'utf8')).toBe('keep-other-run\n');
			expect(() => readFileSync(join(runAbs, 'out', 'result.json'))).toThrow();
		});
	});

	test('rejects stale parent codeSha256/planCommit in transport screenshots and prior eye-review receipts', () => {
		const input = transportFixture();
		const staged = stageUiPartBundle(input, { host: 'harbor-mbp-2' });
		try {
			const oldHash = '0'.repeat(64);
			expect(() =>
				checkShotBoundMeta({ codeSha256: oldHash }, staged.manifest)
			).toThrow(/codeSha256 mismatch/);
			expect(() =>
				checkShotBoundMeta({ planSha256: oldHash }, staged.manifest)
			).toThrow(/planSha256 mismatch/);
			expect(() =>
				verifyUiPartReturnedProof(staged.manifest, {
					ok: true,
					passed: true,
					part: staged.manifest.part,
					target: staged.manifest.target,
					planSha256: staged.manifest.planSha256,
					codeSha256: staged.manifest.codeSha256,
					rowSha256: staged.manifest.rowSha256,
					planCommit: '0'.repeat(40)
				})
			).toThrow(/planCommit/);
		} finally {
			disposeUiPartStage(staged.stageDir);
		}

		const prior = [
			{
				stepId: 'test-part-and-eye-review',
				status: 'passed' as const,
				attempts: 1,
				costUsd: 0,
				outputs: ['part-review-result'],
				codeSha256: '1'.repeat(64),
				judgeImageProof: {
					model: 'gemini-4-hydrogen',
					imageCount: 1,
					visibleDetails: ['ok'],
					images: [
						{
							part: 'Vault',
							state: 'populated',
							viewport: 'desktop',
							path: 'desktop.png',
							sha256: '2'.repeat(64),
							width: 1440,
							height: 900,
							kind: 'viewport' as const
						}
					]
				}
			}
		];
		const stale = extractPriorEyeReviewCoverage(prior, '9'.repeat(64));
		expect(stale.alreadyReviewed.size).toBe(0);
		const matching = extractPriorEyeReviewCoverage(prior, '1'.repeat(64));
		expect(matching.alreadyReviewed.has('Vault::populated')).toBe(true);
	});

	test('compare-ui-render-hosts checks 3 accepted parts, refuses root user and code hash mismatch', async () => {
		expect(DEFAULT_COMPARE_PARTS).toEqual(['Vault', 'ProjectParts', 'NeedsYouAnswer']);
		expect(() => assertNonRootSshUser('root')).toThrow(/forbidden/);
		expect(assertNonRootSshUser('harness')).toBe('harness');

		const makePng = (r: number) => {
			const png = new PNG({ width: 10, height: 10 });
			for (let i = 0; i < png.data.length; i += 4) {
				png.data[i] = r;
				png.data[i + 1] = 100;
				png.data[i + 2] = 150;
				png.data[i + 3] = 255;
			}
			return PNG.sync.write(png);
		};

		await withTempDir('compare-hosts-', async (dir) => {
			const dirA = join(dir, 'mb2');
			const dirB = join(dir, 'nuc');
			mkdirSync(dirA, { recursive: true });
			mkdirSync(dirB, { recursive: true });
			writeFileSync(join(dirA, 'meta.json'), JSON.stringify({ codeSha256: 'a'.repeat(64), planCommit: 'b'.repeat(40) }));
			writeFileSync(join(dirB, 'meta.json'), JSON.stringify({ codeSha256: 'a'.repeat(64), planCommit: 'b'.repeat(40) }));
			for (const part of DEFAULT_COMPARE_PARTS) {
				mkdirSync(join(dirA, part), { recursive: true });
				mkdirSync(join(dirB, part), { recursive: true });
				writeFileSync(join(dirA, part, 'desktop.png'), makePng(50));
				writeFileSync(join(dirB, part, 'desktop.png'), makePng(52)); // delta 2 <= tolerance 4
			}
			const passReport = compareHostCaptureDirs(dirA, dirB);
			expect(passReport.withinThreshold).toBe(true);
			expect(passReport.recommendation).toBe('allow-nuc-render');

			// Large pixel difference keeps pictures on MB2
			writeFileSync(join(dirB, 'Vault', 'desktop.png'), makePng(200));
			const failReport = compareHostCaptureDirs(dirA, dirB);
			expect(failReport.withinThreshold).toBe(false);
			expect(failReport.recommendation).toBe('mb2-render-only-nuc-headless');

			// Mismatched codeSha256 is refused
			writeFileSync(join(dirB, 'meta.json'), JSON.stringify({ codeSha256: 'f'.repeat(64), planCommit: 'b'.repeat(40) }));
			expect(() => compareHostCaptureDirs(dirA, dirB)).toThrow(/codeSha256 mismatch/);
		});
	});
});
