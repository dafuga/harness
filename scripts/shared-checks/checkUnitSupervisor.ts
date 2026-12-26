import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { checkGit } from './checkGit';
import { ensureDiskTmpEnvironment } from './checkScratchEnv';
import { poolCall } from './checkUnitClient';
import { socketPath } from './checkUnitBroker';

const home = join(homedir(), '.local/state/harness/test-units');
const root = join(home, 'main');
const lock = join(home, 'owner');
const upstream = () => checkGit(process.cwd(), ['rev-parse', 'refs/remotes/origin/main^{commit}']);

export function acquire(path: string) {
	try {
		if (existsSync(path)) {
			const pid = Number(readFileSync(path, 'utf8'));
			if (!Number.isSafeInteger(pid) || pid < 1) return false;
			try {
				process.kill(pid, 0);
				return false;
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code !== 'ESRCH') return false;
				unlinkSync(path);
			}
		}
		writeFileSync(path, String(process.pid), { flag: 'wx', mode: 0o600 });
		return true;
	} catch {
		return false;
	}
}

// A switch interrupted before HEAD moves can leave the entire target staged.
// Only finish that exact switch. Never reset, stash, or overwrite local edits.
function matchesTarget(directory: string, pin: string) {
	return (
		!checkGit(directory, ['diff', '--cached', '--name-only', pin, '--']) &&
		!checkGit(directory, ['diff', '--name-only', '--']) &&
		!checkGit(directory, ['ls-files', '--others', '--exclude-standard'])
	);
}

export async function prepareWorktree(repo: string, directory: string, pin: string) {
	if (!/^[a-f0-9]{40}$/.test(pin)) throw Error('Invalid main commit');
	if (!existsSync(directory)) checkGit(repo, ['worktree', 'add', '--detach', directory, pin]);
	if (
		checkGit(directory, ['rev-parse', '--path-format=absolute', '--git-common-dir']) !==
		checkGit(repo, ['rev-parse', '--path-format=absolute', '--git-common-dir'])
	)
		throw Error('Wrong pool worktree');
	if (
		checkGit(directory, ['branch', '--show-current']) ||
		(checkGit(directory, ['status', '--porcelain']) && !matchesTarget(directory, pin))
	)
		throw Error('Pool tree is not clean and detached');
	if (checkGit(directory, ['rev-parse', 'HEAD']) !== pin)
		checkGit(directory, ['switch', '--detach', pin]);
}

async function status() {
	return poolCall(root, '', 'status')
		.then((body) => JSON.parse(body))
		.catch(() => null);
}
async function boot(pin: string) {
	await prepareWorktree(process.cwd(), root, pin);
	const socket = socketPath(root);
	if (existsSync(socket) && !(await status())) unlinkSync(socket);
	const env = ensureDiskTmpEnvironment(process.env);
	const install = Bun.spawn(['bun', 'install', '--frozen-lockfile'], {
		cwd: root,
		env,
		stdout: 'ignore',
		stderr: 'ignore'
	});
	if (await install.exited) throw Error('Unit worker dependencies unavailable');
	return Bun.spawn(['bun', 'src/cli/index.ts', 'test', 'units', '--serve'], {
		cwd: root,
		env: { ...env, HARNESS_SUPERVISED_POOL: '1' },
		stdout: 'ignore',
		stderr: 'ignore'
	});
}
/** A pool that ignores the stop signal must not keep the host on an old commit. */
export async function stopPool(
	child: { kill: (signal?: NodeJS.Signals) => void; exited: Promise<unknown> },
	graceMs = 30000
) {
	child.kill();
	const stopped = await Promise.race([
		child.exited.then(() => true),
		delay(graceMs, false, { ref: false })
	]);
	if (stopped) return;
	child.kill('SIGKILL');
	await child.exited;
}
async function watch() {
	let child: Awaited<ReturnType<typeof boot>> | undefined;
	let stopping = false;
	process.once('SIGTERM', () => {
		stopping = true;
		child?.kill();
	});
	while (!stopping) {
		try {
			const pin = upstream();
			const pool = await status();
			if (pool && pool.pin !== pin && !pool.busy && child) await stopPool(child);
			if (!(await status()) && (!child || child.exitCode !== null)) child = await boot(pin);
		} catch {
			/* The host stays available while dependencies or main are unavailable. */
		}
		await delay(15000);
	}
}

if (import.meta.main) {
	const remote = checkGit(process.cwd(), ['remote', 'get-url', 'origin']);
	if (!/^(https:\/\/github.com\/|git@github.com:)dafuga\/harness(?:\.git)?$/i.test(remote))
		process.exit(1);
	mkdirSync(home, { recursive: true, mode: 0o700 });
	// No top-level await here: bundled into the CLI it deadlocks every command before it starts.
	if (acquire(lock)) void watch().finally(() => unlinkSync(lock));
}
