// @harness-uid u_sbz3zzk4fx
import { spawnSync } from 'node:child_process';
import {
	closeSync,
	unlinkSync,
	writeFileSync,
	constants,
	fstatSync,
	lstatSync,
	openSync,
	readFileSync,
	realpathSync
} from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { trustedCheckRemote } from './checkCache';
import { checkGit } from './checkGit';
import * as policy from './checkScheduling';
import { pullNuc, runShard } from './checkNucPull';

const markerText = 'harbor-mbp-2\n';
const shard = 'scripts/shared-checks/checkPrimaryShard.ts';

function machine() {
	const home = homedir();
	const state = join(home, '.local/state/harness/shared-checks');
	const repo = join(state, 'linux-runtime');
	const user = userInfo();
	if (user.username !== 'harness' || user.homedir !== home || process.platform !== 'linux')
		throw new Error('Wrong account');
	const node = JSON.parse(readFileSync(join(home, '.config/harness/tracker.json'), 'utf8'))
		.node as string;
	return {
		home,
		state,
		repo,
		node,
		user: user.username as string,
		platform: String(process.platform),
		arch: String(process.arch),
		ci: process.env.GITHUB_ACTIONS === 'true',
		tool: (name: string) => !!Bun.which(name)
	};
}

function inspectLock(file: string) {
	const info = lstatSync(file, { throwIfNoEntry: false });
	if (
		info &&
		(!info.isFile() || info.nlink !== 1 || info.size !== 0 || info.uid !== process.getuid?.())
	)
		throw new Error('Unexpected lock file');
	return !!info;
}

function acquire(file: string, create = true) {
	inspectLock(file);
	const fd = openSync(
		file,
		constants.O_RDONLY | constants.O_NOFOLLOW | (create ? constants.O_CREAT : 0),
		0o600
	);
	try {
		const info = fstatSync(fd);
		if (
			!info.isFile() ||
			info.nlink !== 1 ||
			info.size !== 0 ||
			info.uid !== process.getuid?.() ||
			spawnSync('/usr/bin/flock', ['-n', '0'], { stdio: [fd, 'ignore', 'ignore'] }).status !== 0
		)
			throw new Error('NUC already busy');
		return () => closeSync(fd);
	} catch (error) {
		closeSync(fd);
		throw error;
	}
}

function identity({ node, platform, arch, user, ci, tool }: ReturnType<typeof machine>) {
	if (node !== 'dcnuc3' || platform !== 'linux' || arch !== 'x64' || user !== 'harness' || ci)
		throw new Error('Unexpected NUC identity');
	if (!['bun', 'git', 'node', 'cargo', 'rustc', '/usr/bin/flock'].every(tool))
		throw new Error('Missing NUC tools');
}
export function preflight(host: ReturnType<typeof machine>) {
	identity(host);
	const { state, repo } = host;
	for (const name of ['exact-worker', 'exact-pull']) {
		if (lstatSync(join(state, name), { throwIfNoEntry: false })) throw new Error('Competing queue');
	}
	inspectLock(join(state, 'linux-worker.lock'));
	if (
		realpathSync(repo) !==
			join(realpathSync(host.home), '.local/state/harness/shared-checks/linux-runtime') ||
		!lstatSync(join(repo, shard)).isFile() ||
		!trustedCheckRemote(repo) ||
		checkGit(repo, ['remote', 'get-url', '--push', '--all', 'origin']) !==
			checkGit(repo, ['remote', 'get-url', 'origin'])
	)
		throw new Error('Untrusted runtime');
	return repo;
}

// The foreground worker owns this queue signal only for the lifetime of its lock.
export function workerMarker(
	state: string,
	unlock: () => void,
	peer: 'dcnuc3' | 'harbor-mbp-2' = 'harbor-mbp-2'
) {
	const path = join(state, 'linux-worker');
	const value = peer + '\n';
	let fd: number | undefined;
	function release() {
		try {
			if (fd === undefined) return;
			const original = fstatSync(fd);
			const now = lstatSync(path, { throwIfNoEntry: false });
			if (
				now?.ino === original.ino &&
				now.dev === original.dev &&
				now.nlink === 1 &&
				now.size === value.length &&
				readFileSync(path, 'utf8') === value
			)
				unlinkSync(path);
		} finally {
			if (fd !== undefined) closeSync(fd);
			unlock();
		}
	}
	try {
		fd = openSync(path, 'wx+', 0o600);
		writeFileSync(fd, value);
		return release;
	} catch (error) {
		release();
		throw error;
	}
}

export async function serve(stop: AbortSignal, lock: () => () => void, pull: () => Promise<void>) {
	const release = lock();
	try {
		while (!stop.aborted) {
			try {
				await pull();
			} catch (error) {
				if (!stop.aborted) throw error;
			}
			if (!stop.aborted) await sleep(5000, undefined, { signal: stop }).catch(() => undefined);
		}
	} finally {
		release();
	}
}

function ready(active = false) {
	const host = machine();
	preflight(host);
	const marker = join(host.state, 'linux-worker');
	const entry = lstatSync(marker, { throwIfNoEntry: false });
	if (
		active
			? !entry?.isFile() ||
				entry.size !== markerText.length ||
				readFileSync(marker, 'utf8') !== markerText
			: !!entry
	)
		throw new Error('Worker not enabled');
	if (
		checkGit(host.repo, ['rev-parse', '--show-toplevel']) !== host.repo ||
		checkGit(host.repo, ['--no-optional-locks', 'status', '--porcelain']).length
	)
		throw new Error('Expected clean runtime checkout');
	return host;
}

async function start(args: string[], file: string, check: () => void) {
	if (args.length && (args.length !== 1 || args[0] !== '--serve')) throw new Error('Invalid mode');
	if (!args.length) {
		if (inspectLock(file)) acquire(file, false)();
		console.log('NUC local preflight passed. No remote checks performed.');
		return;
	}
	const stop = new AbortController();
	const cancel = () => stop.abort();
	const signals = ['SIGHUP', 'SIGINT', 'SIGTERM'] as const;
	for (const signal of signals) process.on(signal, cancel);
	try {
		await serve(
			stop.signal,
			() => workerMarker(dirname(file), acquire(file)),
			async () => {
				check();
				const active = ready(true);
				const run = (args: string[], signal: AbortSignal) => runShard(active, args, signal);
				await pullNuc(active.repo, stop.signal, run, check);
			}
		);
	} finally {
		for (const signal of signals) process.off(signal, cancel);
	}
}

if (import.meta.main) {
	console.error('retired: use harness test units');
	process.exit(1);
}
async function _archivedMain() {
	try {
		const host = ready();
		const lock = join(host.state, 'linux-worker.lock');
		if (!('nucSelection' in policy)) throw new Error('Missing integrated selector');
		const { withIdleQueue } = await import('./checkNucQueue');
		await withIdleQueue(host.state, (check) => start(process.argv.slice(2), lock, check));
	} catch {
		console.error(
			'NUC preflight refused or worker stopped. Check local identity, runtime, tools, origin and lock.'
		);
		process.exitCode = 75;
	}
}
