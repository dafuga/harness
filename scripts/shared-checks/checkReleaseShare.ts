import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { ExpectedCliError } from '../../src/core/errors';
import { checkGit } from './checkGit';
import { checkPlan } from './checkPlanning';
import { clearReleaseClaims } from './checkReleaseClaims';
import { planReleaseShards } from './checkReleasePlan';
import { localCheckNode } from './checkScheduling';
import type { CheckObservation, CheckRequest, CheckResult, SharedCheck } from './sharedCheck.types';

const peerSchema = z.strictObject({
	node: z.string().regex(/^[a-z0-9-]+$/),
	/** Runs the shared-check client of the other computer with the arguments added to it. */
	command: z.array(z.string().min(1)).min(1)
});
type ReleasePeer = z.infer<typeof peerSchema>;

export interface HostResult {
	host: string;
	result: CheckResult;
}

/** The other computer that shares this one's releases. The file is local, never in the project. */
export function releasePeer(home: string): ReleasePeer {
	try {
		return peerSchema.parse(JSON.parse(readFileSync(join(home, 'release-peer.json'), 'utf8')));
	} catch {
		throw new ExpectedCliError(`--share all needs a valid ${join(home, 'release-peer.json')}.`);
	}
}

function partNames({ shard }: CheckObservation): string[] {
	return shard?.split(' ').filter(Boolean) ?? [];
}

function worst(seen: CheckObservation[]): CheckObservation['verdict'] {
	return (['failed', 'blocked'] as const).find((verdict) =>
		seen.some((check) => check.verdict === verdict)
	);
}

/** Join what every computer ran. A part that no computer reported counts as not run. */
export function joinReleaseHosts(checks: readonly SharedCheck[], hosts: readonly HostResult[]) {
	const seen = hosts.flatMap(({ result }) => result.checks);
	const joined = checks.map((check): CheckObservation => {
		const own = seen.filter(({ id }) => id === check.id);
		const ran = new Set(own.flatMap(partNames));
		const expected = planReleaseShards(checks).filter(({ steps }) =>
			steps.some((step) => step.reported && step.check.id === check.id)
		);
		const reused = own.some(({ source }) => source.endsWith('cache'));
		const missing = reused ? [] : expected.filter(({ name }) => !ran.has(name));
		const verdict = worst(own) ?? (missing.length ? 'blocked' : undefined);
		const times = own.flatMap(({ startedAt }) => startedAt ?? []);
		return {
			...(own[0] ?? { id: check.id, source: 'not-run' }),
			shard: [...ran].join(' '),
			...(times.length && { startedAt: Math.min(...times) }),
			...(own.length && { ms: Math.max(...own.map(({ ms }) => ms ?? 0)) }),
			...(verdict && { verdict })
		};
	});
	const open = joined.filter(({ verdict }) => verdict);
	const parts = hosts.map(({ host, result }) => ({
		host,
		parts: [...new Set(result.checks.flatMap(partNames))],
		...(result.detail && { detail: result.detail })
	}));
	return { status: open.length ? ('failed' as const) : ('passed' as const), checks: joined, parts };
}

/** Run the same shared release on the other computer. It claims its own parts. */
function runPeer(peer: ReleasePeer, args: string[], signal: AbortSignal): Promise<HostResult> {
	const [bin, ...fixed] = peer.command;
	return new Promise((done) => {
		const child = spawn(bin!, [...fixed, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
		let out = '';
		let log = '';
		child.stdout.on('data', (data: Buffer) => (out += data));
		child.stderr.on('data', (data: Buffer) => {
			log += data;
			process.stderr.write(`[${peer.node}] ${data}`);
		});
		const stop = () => {
			const id = /Queued shared check ([0-9a-f-]{36})/.exec(log)?.[1];
			if (id) spawn(bin!, [...fixed, '--cancel', id], { stdio: 'ignore' });
			child.kill('SIGTERM');
		};
		signal.addEventListener('abort', stop, { once: true });
		const finish = (problem: string) => {
			signal.removeEventListener('abort', stop);
			let result: CheckResult;
			try {
				result = JSON.parse(out.trim().split('\n').at(-1) ?? '');
			} catch {
				result = { status: 'blocked', batch: [], checks: [], elapsedMs: 0, detail: problem };
			}
			done({ host: peer.node, result });
		};
		child.once('error', (error) => finish(`${peer.node} could not start: ${error.message}`));
		child.once('close', (code) => finish(`${peer.node} gave no result (exit ${code}).`));
	});
}

export interface ShareInput {
	peer: ReleasePeer;
	request: CheckRequest;
	signal: AbortSignal;
	/** Queue the shared release on this computer. A number means its client stopped early. */
	local: (share: string) => Promise<CheckResult | number>;
}

/** Give one release to both computers at once and report a single result. */
export async function shareRelease({ peer, request, signal, local }: ShareInput) {
	const { repo, commit, item } = request;
	const tree = checkGit(repo, ['rev-parse', `${commit}^{tree}`]);
	const { checks } = await checkPlan({ repo, commit, base: commit, tree }, true);
	const share = randomUUID();
	const started = Date.now();
	const args = ['--release', '--exact', '--json', '--commit', commit, '--share', share];
	if (item) args.push('--item', item);
	const own = async (): Promise<HostResult> => {
		const result = await local(share);
		const detail = `The shared release stopped (exit ${String(result)}).`;
		const stopped = { status: 'blocked' as const, batch: [], checks: [], elapsedMs: 0, detail };
		return { host: localCheckNode(), result: typeof result === 'number' ? stopped : result };
	};
	const hosts = await Promise.all([own(), runPeer(peer, args, signal)]);
	try {
		clearReleaseClaims(repo, share);
	} catch {
		// Leftover claims belong to this finished share ID only, so they cannot affect another run.
	}
	return { ...joinReleaseHosts(checks, hosts), commit, elapsedMs: Date.now() - started };
}
