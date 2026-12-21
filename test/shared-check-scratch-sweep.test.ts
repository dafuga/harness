import { existsSync, mkdirSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	closeCheckScratch,
	diskTmpEnvironment,
	ensureDiskTmpEnvironment,
	harnessTmpBase,
	openCheckScratch
} from '../scripts/shared-checks/checkScratchEnv';
import { checkEnvironment } from '../scripts/shared-checks/checkScheduling';
import {
	DEFAULT_SCRATCH_MAX_AGE_MS,
	isSweepableTmpName,
	sweepHarnessScratch
} from '../scripts/shared-checks/checkScratchSweep';
import { systemdTrackerHost } from '../src/services/projects-sessions/tracker-host-service-install/systemdTrackerHost';
import { withTempDir } from './support/temporary';

function setAge(path: string, nowMs: number, ageMs: number): void {
	const when = new Date(nowMs - ageMs);
	utimesSync(path, when, when);
}

test('diskTmpEnvironment moves unset or /tmp TMPDIR and Node/Playwright caches to disk', () =>
	withTempDir('hss-env-', (home) => {
		const expectedBase = harnessTmpBase(home);
		const fromUnset = diskTmpEnvironment({ HOME: home });
		expect(fromUnset.TMPDIR).toBe(expectedBase);
		expect(fromUnset.TMP).toBe(expectedBase);
		expect(fromUnset.TEMP).toBe(expectedBase);
		expect(fromUnset.NODE_COMPILE_CACHE).toBe(join(expectedBase, 'node-compile-cache'));
		expect(fromUnset.PWTEST_CACHE_DIR).toBe(join(expectedBase, 'playwright-transform-cache'));

		const fromSystemTmp = diskTmpEnvironment({ HOME: home, TMPDIR: '/tmp', TMP: '/tmp/' });
		expect(fromSystemTmp.TMPDIR).toBe(expectedBase);
		expect(fromSystemTmp.TMP).toBe(expectedBase);

		const customDir = join(home, 'custom-tmp');
		const fromCustom = diskTmpEnvironment({
			HOME: home,
			TMPDIR: customDir,
			NODE_COMPILE_CACHE: join(home, 'custom-node')
		});
		expect(fromCustom.TMPDIR).toBe(customDir);
		expect(fromCustom.NODE_COMPILE_CACHE).toBe(join(home, 'custom-node'));

		const ensured = ensureDiskTmpEnvironment({ HOME: home, TMPDIR: '/tmp' });
		expect(existsSync(ensured.TMPDIR!)).toBe(true);
		expect(existsSync(ensured.NODE_COMPILE_CACHE!)).toBe(true);
		expect(existsSync(ensured.PWTEST_CACHE_DIR!)).toBe(true);

		const filtered = checkEnvironment({ ...fromUnset, SYNTHETIC_SECRET: 'blocked' });
		expect(filtered.NODE_COMPILE_CACHE).toBe(fromUnset.NODE_COMPILE_CACHE);
		expect(filtered.PWTEST_CACHE_DIR).toBe(fromUnset.PWTEST_CACHE_DIR);
		expect(filtered.SYNTHETIC_SECRET).toBeUndefined();
	}));

test('openCheckScratch allocates a per-check disk scratch dir and closeCheckScratch removes it', () =>
	withTempDir('hss-open-', (home) => {
		const env: Record<string, string | undefined> = { HOME: home, TMPDIR: '/tmp' };
		const scratch = openCheckScratch(env);
		expect(scratch.startsWith(join(harnessTmpBase(home), 'runs', 'check-'))).toBe(true);
		expect(env.TMPDIR).toBe(scratch);
		expect(env.TMP).toBe(scratch);
		expect(env.TEMP).toBe(scratch);
		expect(existsSync(scratch)).toBe(true);
		expect(existsSync(env.NODE_COMPILE_CACHE!)).toBe(true);
		expect(existsSync(env.PWTEST_CACHE_DIR!)).toBe(true);
		writeFileSync(join(scratch, 'artifact.txt'), 'temp');
		closeCheckScratch(scratch);
		expect(existsSync(scratch)).toBe(false);
	}));

test('isSweepableTmpName matches harness scratch and protects runtime IPC directories', () => {
	for (const safe of [
		'node-compile-cache',
		'playwright-transform-cache-1001',
		'playwright_chromiumdev_profile-PRXsK8',
		'.org.chromium.Chromium.abc123',
		'xvfb-run.1234',
		'preview-artifacts',
		'testfactory-70v4h3.nx1hX4Nh',
		'harness-history-api-q3QKI8',
		'harness-verification-api-gDtyF9',
		'harness-console-host-YxAHRJ',
		'tmp.AbCdEf12',
		'snapshot-abc123',
		'verify-xyz',
		'36gt6n-base-eLijy5',
		'hwv1hp.1Fs38O'
	])
		expect(isSweepableTmpName(safe)).toBe(true);

	for (const protectedName of [
		'tmux-1001',
		'ssh-XXXXXX1234',
		'claude-1001',
		'antigravity-ipc',
		'harness-runs-1001',
		'.X11-unix',
		'.X111-lock',
		'systemd-private-abc',
		'random-other-dir'
	])
		expect(isSweepableTmpName(protectedName)).toBe(false);
});

function buildSweepFixture(root: string, nowMs: number) {
	const oldAge = DEFAULT_SCRATCH_MAX_AGE_MS + 60_000;
	const freshAge = DEFAULT_SCRATCH_MAX_AGE_MS - 60_000;
	const [runsDir, fakeTmp, target] = ['runs', 'tmp', 'keep-target'].map((n) => join(root, n));
	const [oldRun, freshRun, activeRun, childUpdatedRun, link] = [
		'run-old',
		'run-fresh',
		'run-active',
		'run-child-fresh',
		'run-link'
	].map((n) => join(runsDir, n));
	const [oldTmpScratch, protectedTmp] = ['testfactory-old', 'tmux-1001'].map((n) =>
		join(fakeTmp, n)
	);
	for (const dir of [
		runsDir,
		fakeTmp,
		target,
		oldRun,
		freshRun,
		activeRun,
		childUpdatedRun,
		oldTmpScratch,
		protectedTmp
	])
		mkdirSync(dir);
	writeFileSync(join(oldRun, 'a'), '1');
	writeFileSync(join(childUpdatedRun, 'recent'), '2');
	symlinkSync(target, link);
	for (const p of [
		join(oldRun, 'a'),
		oldRun,
		activeRun,
		childUpdatedRun,
		oldTmpScratch,
		protectedTmp
	])
		setAge(p, nowMs, oldAge);
	for (const p of [freshRun, join(childUpdatedRun, 'recent')]) setAge(p, nowMs, freshAge);
	return {
		roots: [
			{ path: runsDir, matchAll: true },
			{ path: fakeTmp, matchAll: false }
		],
		inUse: new Set([join(activeRun, 'lock')]),
		oldRun,
		freshRun,
		activeRun,
		childUpdatedRun,
		oldTmpScratch,
		protectedTmp,
		link,
		target
	};
}

test('sweepHarnessScratch removes only old unused owned scratch and preserves recent, in-use, protected, and symlink entries', () =>
	withTempDir('hss-sweep-', (root) => {
		const nowMs = Date.UTC(2026, 11, 21, 12, 0, 0);
		const fx = buildSweepFixture(root, nowMs);

		const dry = sweepHarnessScratch({
			roots: fx.roots,
			nowMs,
			apply: false,
			inUsePaths: () => fx.inUse
		});
		expect(dry.candidates.sort()).toEqual([fx.oldRun, fx.oldTmpScratch].sort());
		expect(dry.removed).toEqual([]);
		expect(dry.skippedInUse).toEqual([fx.activeRun]);
		expect(dry.skippedRecent.sort()).toEqual([fx.childUpdatedRun, fx.freshRun].sort());
		expect(existsSync(fx.oldRun)).toBe(true);

		const wrongUid = sweepHarnessScratch({
			roots: fx.roots,
			uid: (process.getuid?.() ?? 0) + 1,
			nowMs,
			apply: true,
			inUsePaths: () => fx.inUse
		});
		expect(wrongUid.removed).toEqual([]);
		expect(existsSync(fx.oldRun)).toBe(true);

		const applied = sweepHarnessScratch({
			roots: fx.roots,
			nowMs,
			apply: true,
			inUsePaths: () => fx.inUse
		});
		expect(applied.removed.sort()).toEqual([fx.oldRun, fx.oldTmpScratch].sort());
		expect(existsSync(fx.oldRun)).toBe(false);
		expect(existsSync(fx.oldTmpScratch)).toBe(false);
		expect(existsSync(fx.freshRun)).toBe(true);
		expect(existsSync(fx.activeRun)).toBe(true);
		expect(existsSync(fx.childUpdatedRun)).toBe(true);
		expect(existsSync(fx.protectedTmp)).toBe(true);
		expect(existsSync(fx.link)).toBe(true);
		expect(existsSync(fx.target)).toBe(true);
	}));

test('systemdTrackerHost configures disk-backed TMPDIR and Node/Playwright caches', () =>
	withTempDir('hss-unit-', (home) => {
		const files = systemdTrackerHost.files(
			{
				executable: '/opt/harness',
				config: join(home, 'tracker.json'),
				role: 'spoke',
				database: join(home, 'tracker.sqlite'),
				home,
				uid: 1001
			},
			{ run: () => ({ status: 0, stdout: '' }), start: () => {} }
		);
		const unit = files[0].content;
		const tmpBase = harnessTmpBase(home);
		expect(unit).toContain(`Environment="TMPDIR=${tmpBase}"`);
		expect(unit).toContain(
			`Environment="NODE_COMPILE_CACHE=${join(tmpBase, 'node-compile-cache')}"`
		);
		expect(unit).toContain(
			`Environment="PWTEST_CACHE_DIR=${join(tmpBase, 'playwright-transform-cache')}"`
		);
	}));
