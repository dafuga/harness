import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** Resolve the disk-backed Harness tmp/cache root for a home directory. */
export function harnessTmpBase(home = homedir()): string {
	return join(home, '.cache', 'harness-tmp');
}

function isSharedSystemTmp(value: string | undefined): boolean {
	if (!value) return true;
	const trimmed = value.replace(/\/+$/, '');
	return trimmed === '' || trimmed === '/tmp' || trimmed === '/private/tmp';
}

/** Populate disk-backed TMPDIR and Node/Playwright cache env vars when unset or on /tmp. */
export function diskTmpEnvironment(
	env: Record<string, string | undefined>
): Record<string, string | undefined> {
	const home = env.HOME || homedir();
	const cacheBase = harnessTmpBase(home);
	const tmpBase = isSharedSystemTmp(env.TMPDIR) ? cacheBase : env.TMPDIR!;
	return {
		...env,
		TMPDIR: tmpBase,
		TMP: isSharedSystemTmp(env.TMP) ? tmpBase : env.TMP,
		TEMP: isSharedSystemTmp(env.TEMP) ? tmpBase : env.TEMP,
		NODE_COMPILE_CACHE: env.NODE_COMPILE_CACHE || join(cacheBase, 'node-compile-cache'),
		PWTEST_CACHE_DIR: env.PWTEST_CACHE_DIR || join(cacheBase, 'playwright-transform-cache')
	};
}

/** Populate disk-backed TMPDIR and Node/Playwright cache env vars and ensure directories exist. */
export function ensureDiskTmpEnvironment(
	env: Record<string, string | undefined>,
	extra?: Record<string, string | undefined>
): Record<string, string | undefined> {
	const configured = diskTmpEnvironment(env);
	for (const dir of [
		configured.TMPDIR,
		configured.NODE_COMPILE_CACHE,
		configured.PWTEST_CACHE_DIR
	]) {
		if (dir) mkdirSync(dir, { recursive: true, mode: 0o700 });
	}
	return extra ? { ...configured, ...extra } : configured;
}

/** Create a per-check scratch directory on disk and configure env to use it. */
export function openCheckScratch(env: Record<string, string | undefined>): string {
	const configured = ensureDiskTmpEnvironment(env);
	Object.assign(env, configured);
	const runsDir = join(configured.TMPDIR!, 'runs');
	mkdirSync(runsDir, { recursive: true, mode: 0o700 });
	const scratch = mkdtempSync(join(runsDir, 'check-'));
	env.TMPDIR = scratch;
	env.TMP = scratch;
	env.TEMP = scratch;
	return scratch;
}

/** Remove a per-check scratch directory without failing if it is already gone. */
export function closeCheckScratch(scratch: string): void {
	rmSync(scratch, { recursive: true, force: true, maxRetries: 3 });
}
