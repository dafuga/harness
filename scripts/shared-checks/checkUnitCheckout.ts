import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { checkGit } from './checkGit';
import { acquire, prepareWorktree } from './checkUnitSupervisor';

export class CheckoutBusy extends Error {
	constructor(name: string) {
		super('The ' + name + ' checkout is still in use');
	}
}

export const unitStateHome = () =>
	process.env.HARNESS_UNIT_PEER_HOME ?? join(homedir(), '.local/state/harness/test-units');

async function install(directory: string) {
	const lock = join(directory, 'bun.lock');
	if (!existsSync(lock)) return;
	const key = createHash('sha256').update(readFileSync(lock)).digest('hex');
	const stamp = join(directory, 'node_modules/.harness-lock');
	if (existsSync(stamp) && readFileSync(stamp, 'utf8') === key) return;
	const child = Bun.spawn(['bun', 'install', '--frozen-lockfile'], {
		cwd: directory,
		stdout: 'ignore',
		stderr: 'ignore'
	});
	if (await child.exited) throw Error('Checkout dependencies unavailable');
	writeFileSync(stamp, key);
}

function hasCommit(root: string, commit: string) {
	try {
		checkGit(root, ['cat-file', '-e', commit + '^{commit}']);
		return true;
	} catch {
		return false;
	}
}

/**
 * A lasting checkout keeps its installed packages, built previews and compile cache, so the next
 * commit starts a pool in seconds. One caller uses it at a time.
 */
export async function lastingCheckout(
	root: string,
	name: 'land' | 'base',
	commit: string,
	options: { waitMs?: number; signal?: AbortSignal } = {}
) {
	const home = unitStateHome();
	const directory = join(home, name);
	const lock = join(home, name + '.lock');
	mkdirSync(home, { recursive: true, mode: 0o700 });
	const deadline = Date.now() + (options.waitMs ?? 15 * 60_000);
	while (!acquire(lock)) {
		if (Date.now() > deadline) throw new CheckoutBusy(name);
		await delay(500, undefined, { signal: options.signal });
	}
	const release = () => {
		if (existsSync(lock) && readFileSync(lock, 'utf8') === String(process.pid)) unlinkSync(lock);
	};
	try {
		if (!hasCommit(root, commit)) checkGit(root, ['fetch', '--no-tags', 'origin', commit]);
		await prepareWorktree(root, directory, commit);
		await install(directory);
		return { directory, release };
	} catch (error) {
		release();
		throw error;
	}
}
