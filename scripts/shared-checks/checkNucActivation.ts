// @harness-uid u_sbz3zzk4fx
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
	closeSync,
	constants,
	fstatSync,
	lstatSync,
	openSync,
	readFileSync,
	realpathSync
} from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { runIsolated } from '../../src/utils/reports-media/run-isolated/runIsolated';
import { trustedCheckRemote } from './checkCache';
import { checkGit } from './checkGit';
import { pullNuc } from './checkNucPull';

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

function acquire(file: string) {
	inspectLock(file);
	const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_CREAT, 0o600);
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

export function preflight(host: ReturnType<typeof machine>) {
	const { node, platform, arch, user, ci, state, repo, tool } = host;
	if (node !== 'dcnuc3' || platform !== 'linux' || arch !== 'x64' || user !== 'harness' || ci)
		throw new Error('Unexpected NUC identity');
	if (!['bun', 'git', 'node', 'cargo', 'rustc', '/usr/bin/flock'].every(tool))
		throw new Error('Missing NUC tools');
	for (const name of ['exact-worker', 'exact-pull', 'queue.sqlite', 'worker.sqlite']) {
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

async function runShard(host: ReturnType<typeof machine>, args: string[], signal: AbortSignal) {
	const result = await runIsolated({
		command: process.execPath,
		args: [shard, '--nuc', ...args],
		cwd: host.repo,
		env: process.env,
		signal,
		timeoutMs: 900000,
		maxLogBytes: 4096,
		log: join(host.state, 'logs', 'pull-' + randomUUID() + '.log')
	});
	if (result.status === 'passed') return readFileSync(result.log.path, 'utf8').trim();
}

function ready() {
	const host = machine();
	preflight(host);
	const marker = join(host.state, 'linux-worker');
	if (!lstatSync(marker).isFile() || readFileSync(marker, 'utf8').trim() !== 'harbor-mbp-2')
		throw new Error('Worker not enabled');
	if (
		checkGit(host.repo, ['rev-parse', '--show-toplevel']) !== host.repo ||
		checkGit(host.repo, ['status', '--porcelain', '--untracked-files=normal']).length
	)
		throw new Error('Expected clean runtime checkout');
	return host;
}

async function main(args: string[]) {
	if (args.length && (args.length !== 1 || args[0] !== '--serve')) throw new Error('Invalid mode');
	const host = ready();
	const file = join(host.state, 'linux-worker.lock');
	if (!args.length) {
		if (inspectLock(file)) acquire(file)();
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
			() => acquire(file),
			async () => {
				const active = ready();
				await pullNuc(active.repo, stop.signal, (args, signal) => runShard(active, args, signal));
			}
		);
	} finally {
		for (const signal of signals) process.off(signal, cancel);
	}
}

if (import.meta.main) {
	try {
		await main(process.argv.slice(2));
	} catch {
		console.error(
			'NUC preflight refused or worker stopped. Check local identity, runtime, tools, origin and lock.'
		);
		process.exitCode = 75;
	}
}
