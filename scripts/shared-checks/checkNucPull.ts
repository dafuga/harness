// @harness-uid u_sbz3zzk4fx
import { runIsolated } from '../../src/utils/reports-media/run-isolated/runIsolated';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { setInterval, clearInterval } from 'node:timers';
import { randomUUID } from 'node:crypto';
import { checkGit, emptyCheckCommit } from './checkGit';
import type { PullNucGuards } from './checkPrimaryHostCapacity.types';
import { diskTmpEnvironment } from './checkScratchEnv';
import { validNucJob } from './checkScheduling';

const prefix = 'refs/harness/nuc/v1/';
const offerRef = prefix + 'offer';
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

function refs(repo: string, names: string[]) {
	const lines = checkGit(repo, ['ls-remote', '--refs', 'origin', ...names]).split('\n');
	const listed = new Map<string, string>();
	for (const line of lines) {
		if (!line) continue;
		const [oid, name] = line.split('\t');
		if (!names.includes(name) || !/^[0-9a-f]{40}$/.test(oid) || listed.has(name))
			throw new Error('Invalid Git advertisement');
		listed.set(name, oid);
	}
	return listed;
}

function readMessage(repo: string, ref: string, oid: string) {
	checkGit(repo, ['fetch', '--no-tags', '--no-auto-gc', '--no-write-fetch-head', 'origin', ref]);
	const message = checkGit(repo, ['show', '-s', '--format=%B', oid]);
	if (message.length > 1024 || emptyCheckCommit(repo, message + '\n', false) !== oid)
		throw new Error('Invalid queue object');
	return message;
}

function assignment(repo: string, offer: string) {
	const text = readMessage(repo, offerRef, offer);
	const { base, commit, tree, nonce, signature, owner, expires } = JSON.parse(text);
	const args = [base, commit, tree, nonce, signature];
	if (
		!args.every((v) => typeof v === 'string') ||
		!validNucJob(args) ||
		!uuid.test(nonce) ||
		typeof owner !== 'string' ||
		!uuid.test(owner) ||
		!Number.isSafeInteger(expires) ||
		expires <= Date.now() ||
		expires > Date.now() + 900000 ||
		JSON.stringify({ base, commit, tree, nonce, signature, owner, expires }) !== text
	)
		return undefined;
	return {
		repo,
		offer,
		args,
		owner,
		expires,
		lease: 'refs/harness/check-inflight/v1/' + tree,
		claimRef: prefix + 'claims/' + nonce,
		resultRef: prefix + 'results/' + nonce
	};
}

function current(job: NonNullable<ReturnType<typeof assignment>>, claim?: string) {
	const { repo, lease, claimRef, resultRef, owner, expires, offer } = job;
	const listed = refs(repo, [offerRef, lease, claimRef, resultRef]);
	const oid = listed.get(lease);
	if (
		!oid ||
		listed.get(offerRef) !== offer ||
		listed.get(claimRef) !== claim ||
		listed.has(resultRef)
	)
		return false;
	const message = readMessage(repo, lease, oid);
	const until = Number(message.split('\n')[1]);
	return (
		Number.isSafeInteger(until) &&
		until > Date.now() &&
		expires > Date.now() &&
		message === ['Harness check lease v1', until, owner].join('\n')
	);
}

function create(repo: string, ref: string, value: object) {
	const oid = emptyCheckCommit(repo, JSON.stringify(value) + '\n', true);
	checkGit(repo, [
		'push',
		'--quiet',
		'--no-verify',
		'--no-follow-tags',
		'--force-with-lease=' + ref + ':',
		'origin',
		oid + ':' + ref
	]);
	return oid;
}

// MB2 owns lease renewal and cleanup. Losing the offer, lease or claim fences even a passing shard.
export async function pullNuc(
	repo: string,
	stop: AbortSignal,
	run: (args: string[], signal: AbortSignal) => Promise<string | undefined>,
	guard: (() => void) | PullNucGuards = () => {}
) {
	if (stop.aborted) return;
	const guards: PullNucGuards = typeof guard === 'function' ? { check: guard } : guard;
	const check = guards.check ?? (() => {});
	let lease: ReturnType<NonNullable<PullNucGuards['leases']>['acquire']>;
	try {
		const offer = refs(repo, [offerRef]).get(offerRef);
		if (!offer) return;
		const job = assignment(repo, offer);
		if (!job || !current(job)) return;
		if (guards.admit && !(await guards.admit()).admitted) return;
		stop.throwIfAborted();
		check();
		if (guards.leases) {
			lease = guards.leases.acquire(guards.host ?? 'dcnuc3', job.args[2]!, guards.maxLeases ?? 1);
			if (!lease) return;
		}
		const claim = create(repo, job.claimRef, { offer, worker: randomUUID() });
		if (!current(job, claim)) return;
		stop.throwIfAborted();
		const receipt = await monitored(job, claim, stop, { run, check });
		if (canPublish(job, claim, stop, receipt)) {
			check();
			create(repo, job.resultRef, { offer, claim, receipt });
		}
	} catch {
		if (!stop.aborted) console.warn('NUC offer unavailable or ownership lost.');
	} finally {
		lease?.release();
	}
}

async function monitored(
	job: NonNullable<ReturnType<typeof assignment>>,
	claim: string,
	stop: AbortSignal,
	{ run, check }: { run: Parameters<typeof pullNuc>[2]; check: () => void }
) {
	const lost = new AbortController();
	const signal = AbortSignal.any([
		stop,
		lost.signal,
		AbortSignal.timeout(Math.max(0, job.expires - Date.now()))
	]);
	const watch = setInterval(() => {
		try {
			check();
			if (!current(job, claim)) lost.abort();
		} catch {
			lost.abort();
		}
	}, 10000);
	try {
		check();
		const receipt = await run(job.args, signal);
		return signal.aborted ? undefined : receipt;
	} finally {
		clearInterval(watch);
	}
}

function canPublish(
	job: NonNullable<ReturnType<typeof assignment>>,
	claim: string,
	stop: AbortSignal,
	receipt: string | undefined
) {
	return receipt && /^[a-f0-9]{64}$/.test(receipt) && !stop.aborted && current(job, claim);
}

export async function runShard(
	host: { state: string; repo: string },
	args: string[],
	signal: AbortSignal
) {
	const scratch = await mkdtemp(join(host.state, 'shard-'));
	try {
		const result = await runIsolated({
			command: process.execPath,
			args: ['scripts/shared-checks/checkPrimaryShard.ts', '--nuc', ...args],
			cwd: host.repo,
			env: { ...diskTmpEnvironment(process.env), TMPDIR: scratch, TMP: scratch, TEMP: scratch },
			signal,
			timeoutMs: 900000,
			maxLogBytes: 4096,
			log: join(host.state, 'logs', 'pull-' + randomUUID() + '.log')
		});
		return result.status === 'passed' ? readFileSync(result.log.path, 'utf8').trim() : undefined;
	} finally {
		await rm(scratch, { recursive: true, force: true, maxRetries: 3 });
	}
}
