import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const entry = 'scripts/shared-checks/checkUnitSupervisor.ts';

/** Start asynchronously from the installed project, never from the project opened by a user. */
export function startUnitPool(env = process.env, home = homedir()) {
	if (env.CI || env.VITEST || env.NODE_ENV === 'test' || env.HARNESS_UNIT_POOL === '0') return;
	void bootstrap(home).catch(() => console.warn('Harness test pool unavailable'));
}
function workerEnv(home: string) {
	const paths = ['.bun/bin', '.local/bin'].map((dir) => join(home, dir));
	const workers = join(home, '.local/state/harness/shared-checks/playwright-browsers');
	const tmpBase = join(home, '.cache', 'harness-tmp');
	return {
		HOME: home,
		PATH: [...paths, '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin'].join(':'),
		LANG: 'en_US.UTF-8',
		TMPDIR: tmpBase,
		TMP: tmpBase,
		TEMP: tmpBase,
		NODE_COMPILE_CACHE: join(tmpBase, 'node-compile-cache'),
		PWTEST_CACHE_DIR: join(tmpBase, 'playwright-transform-cache'),
		...(existsSync(workers) ? { PLAYWRIGHT_BROWSERS_PATH: workers } : {})
	};
}
async function bootstrap(home: string) {
	const repo = join(home, 'projects/harness');
	if (!existsSync(join(repo, '.git'))) return;
	const env = workerEnv(home);
	const git = async (cwd: string, ...args: string[]) =>
		(await run('git', args, { cwd, env, timeout: 60000 })).stdout.trim();
	const remote = await git(repo, 'remote', 'get-url', 'origin');
	if (!/^(https:\/\/github\.com\/|git@github\.com:)dafuga\/harness(?:\.git)?$/i.test(remote))
		return;
	const pin = await git(repo, 'rev-parse', 'refs/remotes/origin/main^{commit}');
	await git(repo, 'cat-file', '-e', pin + ':' + entry);
	const state = join(home, '.local/state/harness/test-units');
	await Promise.all(
		[state, env.TMPDIR, env.NODE_COMPILE_CACHE, env.PWTEST_CACHE_DIR].map((dir) =>
			mkdir(dir, { recursive: true, mode: 0o700 })
		)
	);
	const cwd = join(state, 'main');
	if (!existsSync(cwd)) await git(repo, 'worktree', 'add', '--detach', cwd, pin);
	const common = (dir: string) =>
		git(dir, 'rev-parse', '--path-format=absolute', '--git-common-dir');
	if ((await common(repo)) !== (await common(cwd))) return;
	if ((await git(cwd, 'branch', '--show-current')) || (await git(cwd, 'status', '--porcelain')))
		return;
	await git(cwd, 'merge-base', '--is-ancestor', 'HEAD', pin);
	if (!existsSync(join(cwd, entry))) await git(cwd, 'switch', '--detach', pin);
	if (!existsSync(join(cwd, 'node_modules')))
		await run('bun', ['install', '--frozen-lockfile'], { cwd, env, timeout: 180000 });
	const child = spawn('bun', [entry], { cwd, detached: true, stdio: 'ignore', env });
	child.on('error', () => console.warn('Harness test pool unavailable'));
	child.unref();
}
