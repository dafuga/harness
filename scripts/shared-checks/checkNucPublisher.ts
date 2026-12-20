// @harness-uid u_sbz3zzk4fx
import { Database } from 'bun:sqlite';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { trustedCheckRemote } from './checkCache';
import { randomUUID } from 'node:crypto';
import { withSharedCheckLease } from './checkLease';
import { runNuc } from './checkPrimaryDispatch';
import { codePartAffinityKey } from './checkPrimaryHostCapacity';
import type { HostDispatchGate } from './checkPrimaryHostCapacity.types';
import type { CheckObservation, CandidateRun } from './sharedCheck.types';
import { checkGit, checkMain } from './checkGit';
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
		!['harbor-mbp-2', 'daniel-primary-mbp'].includes(node) ||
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

// Latch only during admission. The ordinary Mac drainer remains the sole queue authority.
export async function publisher(
	host: ReturnType<typeof machine>,
	enable: boolean,
	signal: AbortSignal,
	serve?: () => Promise<number>
) {
	signal.throwIfAborted();
	const release = reserve(checkHost(host), enable);
	if (!release) return;
	try {
		console.log('Mac NUC offers enabled. Interrupt this process to withdraw.');
		if (serve) {
			await serve();
			return;
		}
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
		if (args.length && !(Number(process.env.TRACKER_RUN_ID) > 0))
			throw new Error('Tracker context required');
		const { runSharedChecks } = await import('../shared-checks');
		await publisher(host, args.length === 1, stop.signal, () =>
			runSharedChecks(undefined, ['--serve'], stop.signal)
		);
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
			'Mac publisher refused. Check queue latch, markers, host and integrated checkout.'
		);
		process.exitCode = 75;
	}
}

function offerDetails({ candidate, plan }: Omit<CandidateRun, 'cache'>) {
	const selected = scheduling.nucSelection(plan);
	if (!selected) return undefined;
	const linux: CheckObservation[] = selected.checks.map((check) => ({
		id: check.id,
		key: scheduling.nucKey(check),
		source: 'executed'
	}));
	const nonce = randomUUID();
	const expected = scheduling.nucReceipt(candidate, plan, nonce);
	const signature = scheduling.nucReceipt(candidate, plan, 'plan');
	const detail =
		'Executed on dcnuc3: ' +
		linux.length +
		' (' +
		linux
			.slice(0, 4)
			.map((c) => c.id)
			.join(', ') +
		'). Receipt ' +
		expected;
	return { selected, linux, nonce, expected, signature, detail };
}

export async function routeNucCandidate(
	input: Omit<CandidateRun, 'cache'> & { hostGate?: HostDispatchGate },
	signal: AbortSignal,
	active = Promise.resolve(),
	claimed = () => {}
) {
	const { candidate, queue, plan, hostGate } = input;
	const work = offerDetails(input);
	if (!work || !trustedCheckRemote(candidate.repo)) return;
	const { selected, linux, nonce, expected, signature } = work;
	const gate = hostGate
		? { ...hostGate, partKey: hostGate.partKey ?? codePartAffinityKey(selected) }
		: undefined;
	const proof = await withSharedCheckLease(
		candidate,
		'origin',
		signal,
		async (lease, owner) => {
			claimed();
			lease.throwIfAborted();
			const job = { ...candidate, signature, owner, expected, ...(gate ? { hostGate: gate } : {}) };
			const receipt = await runNuc(queue.home, job, nonce, lease);
			if (receipt !== expected) return undefined;
			if (selected === plan) return linux;
			await active;
			lease.throwIfAborted();
			const { completeNucPlan } = await import('./checkExecution');
			return completeNucPlan({ queue, candidate, plan }, linux, lease);
		},
		true
	);

	signal.throwIfAborted();
	if (!proof) return;
	if (checkMain(candidate.repo) !== candidate.base)
		throw new Error('Base changed during NUC checks.');
	return { checks: proof, detail: work.detail };
}
