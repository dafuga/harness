import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ExpectedCliError } from '../../src/core/errors';
import { setTimeout as delay } from 'node:timers/promises';
import { checkGit, emptyCheckCommit } from './checkGit';
import type { ClaimLease } from './checkRelease.types';

export const claimRefPrefix = 'refs/harness/release-part/v1/';
/** GitHub may be unreachable for a while. Give up only after this many tries in a row. */
const maxTries = 100;

export function activeClaimMessage(node: string, owner: string, expires: number): string {
	return `Harness release part\n${node} ${owner} ${expires}\n`;
}

export function doneClaimMessage(node: string, owner: string): string {
	return `Harness release part done\n${node} ${owner}\n`;
}

export function parseClaimMessage(message: string): { done: boolean; expires: number } {
	const [header, body = ''] = message.split('\n');
	if (header === 'Harness release part done') return { done: true, expires: Infinity };
	const expires = Number(body.trim().split(/\s+/)[2]);
	return {
		done: false,
		expires: Number.isSafeInteger(expires) && expires > 0 ? expires : Infinity
	};
}

/** One lost answer from GitHub must not end a long run, so ask again. */
export async function patiently<T>(
	read: () => T | Promise<T>,
	waitMs = 3_000,
	signal?: AbortSignal
): Promise<T> {
	for (let tries = 1; ; tries++) {
		try {
			return await read();
		} catch (error) {
			if (tries >= maxTries || signal?.aborted) throw error;
			await delay(waitMs);
		}
	}
}

// Remote calls can take seconds. Keep the worker responsive to other shards and heartbeats.
const git = promisify(execFile);
async function remoteGit(repo: string, args: string[]) {
	try {
		const { stdout } = await git(
			process.platform === 'darwin' ? '/usr/bin/git' : 'git',
			['-C', repo, ...args],
			{
				encoding: 'utf8',
				timeout: 60_000,
				maxBuffer: 8 * 1024 * 1024,
				env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_LFS_SKIP_SMUDGE: '1' }
			}
		);
		return stdout.trimEnd();
	} catch {
		throw new ExpectedCliError(`git ${args[0]} failed during release coordination`);
	}
}

export async function pushClaim(
	repo: string,
	ref: string,
	expected: string,
	message: string
): Promise<string | undefined> {
	const oid = emptyCheckCommit(repo, message, true);
	try {
		const lease = `--force-with-lease=${ref}:${expected}`;
		await remoteGit(repo, ['push', '--quiet', '--no-verify', lease, 'origin', `${oid}:${ref}`]);
		return oid;
	} catch {
		// Another computer won it, or the push reached origin and only its answer was lost.
		const held = await patiently(() => remoteGit(repo, ['ls-remote', '--refs', 'origin', ref]));
		return held.split('\t')[0] === oid ? oid : undefined;
	}
}

export async function readClaimEntries(
	repo: string,
	refs: string,
	parsed: Map<string, { done: boolean; expires: number }>
): Promise<[string, string][]> {
	const listed = await remoteGit(repo, ['ls-remote', '--refs', 'origin', refs + '*']);
	const entries = listed
		.split('\n')
		.map((line) => line.split('\t'))
		.filter((pair): pair is [string, string] => Boolean(pair[0] && pair[1]));
	const missing = entries.filter(([oid]) => !parsed.has(oid)).map(([, ref]) => ref);
	if (!missing.length) return entries;
	try {
		await remoteGit(repo, [
			'fetch',
			'--no-tags',
			'--no-auto-gc',
			'--no-write-fetch-head',
			'origin',
			...missing
		]);
	} catch {
		// A ref moved or vanished mid-fetch; treat unknown OIDs as taken until the next poll.
	}
	for (const [oid] of entries) {
		if (parsed.has(oid)) continue;
		try {
			parsed.set(oid, parseClaimMessage(await remoteGit(repo, ['show', '-s', '--format=%B', oid])));
		} catch {
			// Leave unparsed until the next poll reads the updated ref.
		}
	}
	return entries;
}

type Renewal = { ref: string; expected: string; message: string; oid: string };

// Git can accept a subset of the refs. Reconcile each lease independently after a rejection.
async function sendRenewals(repo: string, batch: Renewal[]) {
	for (const row of batch) row.oid = emptyCheckCommit(repo, row.message, true);
	const guards = batch.map(({ ref, expected }) => `--force-with-lease=${ref}:${expected}`);
	const updates = batch.map(({ oid, ref }) => `${oid}:${ref}`);
	try {
		await remoteGit(repo, ['push', '--quiet', '--no-verify', ...guards, 'origin', ...updates]);
		return new Map(batch.map(({ ref, oid }) => [ref, oid]));
	} catch {
		const held = await remoteGit(repo, [
			'ls-remote',
			'--refs',
			'origin',
			...batch.map((r) => r.ref)
		]);
		return new Map(
			held.split('\n').map((line) => {
				const [oid, ref] = line.split('\t');
				return [ref, oid];
			})
		);
	}
}

export function renewalBatch(repo: string) {
	let next: { rows: Renewal[]; result: ReturnType<typeof sendRenewals> } | undefined;
	return async (ref: string, expected: string, message: string) => {
		const row = { ref, expected, message, oid: '' };
		if (!next) {
			const rows: Renewal[] = [];
			next = {
				rows,
				result: Promise.resolve().then(() => {
					next = undefined;
					return sendRenewals(repo, rows);
				})
			};
		}
		next.rows.push(row);
		const held = (await next.result).get(ref);
		return held === row.oid || held === expected ? held : undefined;
	};
}

export function makeClaimLease(
	repo: string,
	ref: string,
	initialOid: string,
	ctx: {
		batch: ReturnType<typeof renewalBatch>;
		node: string;
		owner: string;
		leaseMs: number;
		renewMs: number;
		now: () => number;
		parsed: Map<string, { done: boolean; expires: number }>;
	}
): ClaimLease {
	let currentOid = initialOid;
	let pending: Promise<boolean> | undefined;
	let finishing = false;
	const renew = async () => {
		const expires = ctx.now() + ctx.leaseMs;
		const msg = activeClaimMessage(ctx.node, ctx.owner, expires);
		const nextOid = await ctx.batch(ref, currentOid, msg);
		if (!nextOid) return false;
		if (nextOid !== currentOid) ctx.parsed.set(nextOid, { done: false, expires });
		currentOid = nextOid;
		return true;
	};
	return {
		renewMs: ctx.renewMs,
		renew: () => {
			if (finishing) return Promise.resolve(false);
			return (pending ??= renew().finally(() => {
				pending = undefined;
			}));
		},
		finish: async () => {
			finishing = true;
			await pending?.catch(() => false);
			const doneOid = await pushClaim(repo, ref, currentOid, doneClaimMessage(ctx.node, ctx.owner));
			if (!doneOid) return;
			currentOid = doneOid;
			ctx.parsed.set(doneOid, { done: true, expires: Infinity });
		}
	};
}

/** Remove the claims once every computer has reported. */
export function clearReleaseClaims(repo: string, share: string): void {
	const listed = checkGit(repo, ['ls-remote', '--refs', 'origin', `${claimRefPrefix}${share}/*`]);
	const refs = listed.split('\n').flatMap((line) => line.split('\t')[1] ?? []);
	if (refs.length)
		checkGit(repo, ['push', '--quiet', '--no-verify', 'origin', ...refs.map((ref) => ':' + ref)]);
}
