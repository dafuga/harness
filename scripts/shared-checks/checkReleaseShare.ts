import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { ExpectedCliError } from '../../src/core/errors';
import { checkBase, checkGit } from './checkGit';
import { checkPlan } from './checkPlanning';
import { clearReleaseClaims } from './checkReleaseClaims';
import { gateCheckVerdict, joinReleaseHosts, missingSharedParts } from './checkReleaseJoin';
import { planSharedShards } from './checkSharedPlan';
import type { HostResult, ReleasePeer, ReleaseShard, ShareInput } from './checkRelease.types';
import { allowsE2e, localCheckNode } from './checkScheduling';
import type { CheckResult } from './sharedCheck.types';

export { gateCheckVerdict, joinReleaseHosts, missingSharedParts };

const peerSchema = z.strictObject({
	node: z.string().regex(/^[a-z0-9-]+$/),
	/** Runs the shared-check client of the other computer with the arguments added to it. */
	command: z.array(z.string().min(1)).min(1)
});
/** The other computer that shares this one's checks. The file is local, never in the project. */
export function releasePeer(home: string): ReleasePeer {
	try {
		return peerSchema.parse(JSON.parse(readFileSync(join(home, 'release-peer.json'), 'utf8')));
	} catch {
		throw new ExpectedCliError(`--share all needs a valid ${join(home, 'release-peer.json')}.`);
	}
}

/** Run the same shared check on the other computer. It claims its own parts. */
function spawnPeer(peer: ReleasePeer, args: string[], signal: AbortSignal): Promise<HostResult> {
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

function wrapLocalResult(result: CheckResult | number): HostResult {
	const detail = `The shared check stopped (exit ${String(result)}).`;
	const stopped = { status: 'blocked' as const, batch: [], checks: [], elapsedMs: 0, detail };
	return { host: localCheckNode(), result: typeof result === 'number' ? stopped : result };
}

function shareArgs(
	request: ShareInput['request'],
	base: string,
	mode: { share?: string; parts?: string[] }
): string[] {
	const args = ['--exact', '--json', '--commit', request.commit];
	if (request.release) args.unshift('--release');
	else args.push('--share-base', base);
	if (mode.share) args.push('--share', mode.share);
	if (mode.parts) args.push('--parts', mode.parts.join(','));
	if (request.item) args.push('--item', request.item);
	return args;
}

async function recoverLostParts(
	input: ShareInput,
	base: string,
	shards: readonly ReleaseShard[],
	hosts: HostResult[]
): Promise<void> {
	const missing = missingSharedParts(shards, hosts);
	if (!missing.length || input.signal.aborted) return;
	const [localHost, peerHost] = hosts;
	const canBrowser = input.localAllowsBrowser ?? allowsE2e();
	const localAllowed = missing.filter((name) => {
		const shard = shards.find((s) => s.name === name);
		return canBrowser || !shard?.steps.some(({ check }) => check.browser);
	});
	if (localHost && localHost.result.status !== 'blocked' && localAllowed.length && input.recover) {
		hosts.push(wrapLocalResult(await input.recover(localAllowed)));
		return;
	}
	if (peerHost && peerHost.result.status !== 'blocked') {
		const run = input.runPeer ?? spawnPeer;
		hosts.push(
			await run(input.peer, shareArgs(input.request, base, { parts: missing }), input.signal)
		);
	}
}

/** Give one release or focused PR check to both computers at once and report a single result. */
export async function shareRelease(input: ShareInput) {
	const { peer, request, signal, local } = input;
	const { repo, commit } = request;
	const base = checkBase(request);
	const tree = checkGit(repo, ['rev-parse', `${commit}^{tree}`]);
	const plan = await checkPlan({ repo, commit, base, tree }, Boolean(request.release));
	const started = Date.now();
	const meta = { schemaVersion: 1, mode: plan.mode, base, tree, commit, testedCommit: commit };
	if (plan.mode === 'invalid' || plan.mode === 'unknown')
		return {
			...meta,
			status: 'failed' as const,
			checks: [],
			parts: [],
			detail: plan.reason,
			elapsedMs: Date.now() - started
		};
	const shards = planSharedShards(plan);
	const share = randomUUID();
	const canBrowser = input.localAllowsBrowser ?? allowsE2e();
	const singleLocal =
		shards.length <= 1 &&
		(canBrowser || !shards.some((s) => s.steps.some(({ check }) => check.browser)));
	const run = input.runPeer ?? spawnPeer;
	const hosts = singleLocal
		? [await local(share).then(wrapLocalResult)]
		: await Promise.all([
				local(share).then(wrapLocalResult),
				run(peer, shareArgs(request, base, { share }), signal)
			]);
	if (!singleLocal) await recoverLostParts(input, base, shards, hosts);
	try {
		clearReleaseClaims(repo, share);
	} catch {
		// Leftover claims belong to this finished share ID only, so they cannot affect another run.
	}
	const joined = joinReleaseHosts(plan.checks, hosts, shards);
	const status = await gateCheckVerdict(joined.checks);
	return { ...meta, ...joined, status, elapsedMs: Date.now() - started };
}
