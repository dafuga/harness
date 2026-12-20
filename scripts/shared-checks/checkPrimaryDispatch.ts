// @harness-uid u_sbz3zzk4fx
import { lstatSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
	runIsolated,
	type IsolatedResult
} from '../../src/utils/reports-media/run-isolated/runIsolated';
import { publishNucOffer } from './checkLease';
import { trustedCheckRemote } from './checkCache';
import type { CheckSnapshot } from './checkExecution.types';
import { parseTrackerPlacement } from './checkPrimaryHostCapacity';
import {
	acquireHostGateLease,
	selectPrimaryDispatchHost,
	selectWebHost
} from './checkPrimaryHostLeases';
import type { HostDispatchGate } from './checkPrimaryHostCapacity.types';
import { backgroundArguments, isDedicatedRunner, validNucJob } from './checkScheduling';
import { hasUnsafeCheckCleanup } from './checkTimeouts';
import { isRootUnitCheck, unitShard, unsafeShardCleanup } from './checkUnitWorkers';
import type { CandidateTree, SharedCheck } from './sharedCheck.types';

const primary = 'daniel-primary-mbp';
const tracker = join(homedir(), '.local', 'bin', 'tracker');
const shardFailure = 66;
const shardTimeout = 124;

export async function runUnitAcrossHosts(
	snapshot: CheckSnapshot,
	check: SharedCheck,
	local: (check: SharedCheck) => Promise<IsolatedResult>
): Promise<IsolatedResult & { shardLogs?: string[] }> {
	if (!canDispatch(snapshot.candidate, check)) return await local(check);
	return await runSplitUnitCheck(check, snapshot.signal, {
		local,
		primary: () => runPrimaryShard(snapshot, check)
	});
}

export async function runSplitUnitCheck(
	check: SharedCheck,
	signal: AbortSignal,
	runners: {
		local: (check: SharedCheck) => Promise<IsolatedResult>;
		primary: () => Promise<IsolatedResult>;
	}
): Promise<IsolatedResult & { shardLogs?: string[] }> {
	const started = performance.now();
	const outcomes = await Promise.allSettled([
		runners.local(unitShard(check, 1)),
		runners.primary()
	]);
	signal.throwIfAborted();
	const [local, remote] = outcomes;
	if (local.status === 'rejected') throw local.reason;
	const first = local.value;
	const primary = remote.status === 'fulfilled' ? primaryOutcome(remote.value) : undefined;
	const second =
		primary ?? (first.status === 'passed' ? await runners.local(unitShard(check, 2)) : undefined);
	const outcome =
		first.status === 'failed' || second === undefined
			? first
			: second.status === 'failed' || first.status === 'passed'
				? second
				: first;
	return {
		...outcome,
		survivors: [...first.survivors, ...(second?.survivors ?? [])],
		unknown: first.unknown || !!second?.unknown,
		resisted: (first.resisted ?? 0) + (second?.resisted ?? 0),
		durationMs: performance.now() - started,
		shardLogs: [
			first.log.path,
			remote.status === 'fulfilled' ? remote.value.log.path : undefined,
			second?.log.path
		].filter((path, i, all): path is string => !!path && all.indexOf(path) === i)
	};
}

function primaryOutcome(result: IsolatedResult): IsolatedResult | undefined {
	if (result.exitCode === unsafeShardCleanup) return { ...result, status: 'failed', unknown: true };
	if (hasUnsafeCheckCleanup(result)) return { ...result, status: 'failed' };
	if (result.timedOut || result.exitCode === shardTimeout) return { ...result, status: 'timeout' };
	if (result.exitCode === 0 || result.exitCode === shardFailure) return result;
}

function canDispatch(candidate: CandidateTree, check: SharedCheck): boolean {
	return (
		process.platform === 'darwin' &&
		isRootUnitCheck(check) &&
		!check.command.some((arg) => arg.startsWith('--shard=')) &&
		Number(process.env.TRACKER_RUN_ID) > 0 &&
		isDedicatedRunner() &&
		candidate.commit === candidate.base &&
		trustedCheckRemote(candidate.repo) &&
		primaryFits()
	);
}

function primaryFits(partKey = 'test:unit', gate?: HostDispatchGate): boolean {
	if (gate?.placement)
		return selectPrimaryDispatchHost(partKey, gate.placement, gate).host === primary;
	const parsed = currentCheckPlacement();
	return Boolean(parsed && selectPrimaryDispatchHost(partKey, parsed, gate).host === primary);
}
export function primaryWebFallback(
	partKey: string,
	runtime: 'container' | 'web-review',
	kind: string,
	memoryMiB: number
) {
	return selectWebHost(partKey, currentCheckPlacement(memoryMiB, true), runtime, kind) === primary;
}
export function currentCheckPlacement(memoryMiB?: number, includeUnavailable = false) {
	const demand = memoryMiB ? ['--needs-ram', String(Math.ceil(memoryMiB / 1024))] : [];
	const placement = spawnSync(tracker, ['place', '--kind', 'build', ...demand, '--json'], {
		encoding: 'utf8',
		timeout: 2_500,
		maxBuffer: 64 * 1024,
		stdio: ['ignore', 'pipe', 'ignore']
	});
	if (placement.status !== 0) return undefined;
	const parsed = parseTrackerPlacement(placement.stdout);
	if (
		!parsed?.ranked.every(
			(row) =>
				row &&
				typeof row.node === 'string' &&
				typeof row.fits === 'boolean' &&
				Array.isArray(row.reasons)
		)
	)
		return undefined;
	return includeUnavailable
		? parsed
		: { ...parsed, ranked: parsed.ranked.filter((row) => row.status === 'ok') };
}

function runPrimaryShard(snapshot: CheckSnapshot, check: SharedCheck) {
	const command = primaryShardBootstrap(snapshot.candidate);
	return runIsolated({
		command: '/usr/bin/nice',
		args: backgroundArguments([
			tracker,
			'host-work',
			'ssh',
			primary,
			'--',
			'/usr/bin/ssh',
			'-tt',
			'-o',
			'BatchMode=yes',
			'-o',
			'StrictHostKeyChecking=yes',
			'-o',
			'ConnectTimeout=5',
			'--',
			primary,
			command
		]),
		cwd: snapshot.directory,
		env: process.env,
		signal: snapshot.signal,
		timeoutMs: 2 * (check.timeoutMs ?? 600_000) + 1_800_000,
		log: join(snapshot.queue.home, 'logs', `primary-unit-${randomUUID()}.log`),
		maxLogBytes: 2 * 1024 * 1024
	});
}

export function primaryShardBootstrap(candidate: CandidateTree): string {
	const { commit, tree } = candidate;
	if (![commit, tree].every((value) => /^[0-9a-f]{40}$/.test(value))) return 'exit 75';
	return [
		'export PATH="$HOME/.bun/bin:$HOME/.cargo/bin:$HOME/.local/bin:$PATH"',
		'repo="$HOME/projects/harness"',
		'base=refs/harness/primary-check-shard-base',
		'export GIT_TERMINAL_PROMPT=0 GIT_LFS_SKIP_SMUDGE=1',
		'git -C "$repo" fetch -q --no-tags --no-auto-gc --no-write-fetch-head \\',
		'  https://github.com/dafuga/harness.git "+refs/heads/main:$base" || exit 75',
		`git -C "$repo" merge-base --is-ancestor '${commit}' "$base" || exit 75`,
		`[ "$(git -C "$repo" rev-parse '${commit}^{tree}')" = '${tree}' ] || exit 75`,
		'scratch="$(mktemp -d "${TMPDIR:-/tmp}/harness-unit-shard.XXXXXX")" || exit 75',
		'cleanup() { cd /; git -C "$repo" worktree remove --force "$scratch/checkout" 2>/dev/null; rmdir "$scratch"; }',
		'trap cleanup EXIT',
		"trap 'exit 130' HUP INT TERM",
		`git -C "$repo" worktree add -q --detach "$scratch/checkout" '${commit}' || exit 75`,
		'cd "$scratch/checkout" || exit 75',
		'[ -f scripts/shared-checks/checkPrimaryShard.ts ] || exit 75',
		`bun scripts/shared-checks/checkPrimaryShard.ts '${commit}' '${tree}'`
	].join('\n');
}

export function nucEnabled(home: string): boolean {
	try {
		return (
			process.platform === 'darwin' &&
			process.env.GITHUB_ACTIONS !== 'true' &&
			Number(process.env.TRACKER_RUN_ID) > 0 &&
			['harbor-mbp-2', 'daniel-primary-mbp'].includes(
				JSON.parse(readFileSync(join(homedir(), '.config/harness/tracker.json'), 'utf8')).node
			) &&
			!lstatSync(join(home, 'exact-worker'), { throwIfNoEntry: false }) &&
			!lstatSync(join(home, 'exact-pull'), { throwIfNoEntry: false }) &&
			readFileSync(join(home, 'linux-worker'), 'utf8').trim() === 'dcnuc3'
		);
	} catch {
		return false;
	}
}

export async function runNuc(
	home: string,
	job: CandidateTree & {
		signature: string;
		owner?: string;
		expected: string;
		hostGate?: HostDispatchGate;
	},
	nonce: string,
	signal: AbortSignal
) {
	signal.throwIfAborted();
	const { repo, base, commit, tree, signature, owner, expected, hostGate } = job;
	if (!owner || !validNucJob([base, commit, tree, nonce, signature])) return undefined;
	const expires = Date.now() + 900_000;
	const enabled = () =>
		!signal.aborted && Date.now() < expires && nucEnabled(home) && trustedCheckRemote(repo);
	if (!enabled()) return undefined;
	const gate = await acquireHostGateLease('dcnuc3', hostGate);
	if (!gate.ok) return undefined;
	try {
		const offer = { base, commit, tree, nonce, signature, owner, expires };
		return (await publishNucOffer(repo, offer, expected, enabled)) ? expected : undefined;
	} finally {
		gate.release();
	}
}
