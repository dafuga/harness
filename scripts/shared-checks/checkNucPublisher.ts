// @harness-uid u_sbz3zzk4fx
import { Database } from 'bun:sqlite';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { trustedCheckRemote } from './checkCache';
import { checkGit } from './checkGit';
import { workerMarker } from './checkNucActivation';
import * as scheduling from './checkScheduling';

function machine() {
	const home = homedir();
	if (process.platform !== 'darwin') throw new Error('Wrong platform');
	const node = JSON.parse(readFileSync(join(home, '.config/harness/tracker.json'), 'utf8'))
		.node as string;
	return {
		home,
		repo: process.cwd(),
		node,
		platform: String(process.platform),
		ci: process.env.GITHUB_ACTIONS === 'true'
	};
}

function checkHost(host: ReturnType<typeof machine>) {
	const { home, repo, node, platform, ci } = host;
	if (
		platform !== 'darwin' ||
		node !== 'harbor-mbp-2' ||
		ci ||
		!trustedCheckRemote(repo) ||
		checkGit(repo, ['remote', 'get-url', '--push', '--all', 'origin']) !==
			checkGit(repo, ['remote', 'get-url', 'origin'])
	)
		throw new Error('Wrong host or origin');
	const state = join(home, '.local/state/harness/shared-checks');
	if (realpathSync(state) !== join(realpathSync(home), '.local/state/harness/shared-checks'))
		throw new Error('Unexpected queue path');
	for (const name of ['exact-worker', 'exact-pull', 'linux-worker']) {
		if (lstatSync(join(state, name), { throwIfNoEntry: false }))
			throw new Error('Conflicting dispatcher');
	}
	return state;
}

function reserve(state: string, enable: boolean) {
	const file = join(state, 'worker.sqlite');
	const stat = lstatSync(file);
	if (!stat.isFile() || stat.nlink !== 1 || stat.uid !== process.getuid?.())
		throw new Error('Invalid worker latch');
	const db = new Database(file, enable ? { readwrite: true, create: false } : { readonly: true });
	try {
		db.exec('PRAGMA busy_timeout=0; BEGIN IMMEDIATE');
		if (enable) return workerMarker(state, () => {}, 'dcnuc3');
		return undefined;
	} finally {
		db.close();
	}
}

// Latch only during admission. The ordinary MB2 drainer remains the sole queue authority.
export async function publisher(
	host: ReturnType<typeof machine>,
	enable: boolean,
	signal: AbortSignal
) {
	signal.throwIfAborted();
	const release = reserve(checkHost(host), enable);
	if (!release) return;
	try {
		console.log('MB2 NUC offers enabled. Interrupt this process to withdraw.');
		while (!signal.aborted) await sleep(60000, undefined, { signal }).catch(() => undefined);
	} finally {
		release();
	}
}

async function main(args: string[]) {
	if (args.length && (args.length !== 1 || args[0] !== '--publish'))
		throw new Error('Invalid mode');
	const host = machine();
	if (
		!('nucSelection' in scheduling) ||
		checkGit(host.repo, ['--no-optional-locks', 'status', '--porcelain']).length
	)
		throw new Error('Expected clean, integrated checkout');
	const stop = new AbortController();
	const cancel = () => stop.abort();
	const signals = ['SIGHUP', 'SIGINT', 'SIGTERM'] as const;
	for (const signal of signals) process.on(signal, cancel);
	try {
		await publisher(host, args.length === 1, stop.signal);
		if (!args.length) console.log('MB2 local preflight passed. No remote checks performed.');
	} finally {
		for (const signal of signals) process.off(signal, cancel);
	}
}

if (import.meta.main) {
	try {
		await main(process.argv.slice(2));
	} catch {
		console.error(
			'MB2 publisher refused. Check queue latch, markers, host and integrated checkout.'
		);
		process.exitCode = 75;
	}
}
