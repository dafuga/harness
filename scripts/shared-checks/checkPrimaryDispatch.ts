// @harness-uid u_sbz3zzk4fx
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
	runIsolated,
	type IsolatedResult
} from '../../src/utils/reports-media/run-isolated/runIsolated';
import type { TrackerPlacement } from '../../src/utils/projects-sessions/trackerMachine.types';
import { trustedCheckRemote } from './checkCache';
import type { CheckSnapshot } from './checkExecution.types';
import { allowsE2e, backgroundArguments, validNucJob } from './checkScheduling';
import { isRootUnitCheck, unitShard } from './checkUnitWorkers';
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
	const primary = remote.status === 'fulfilled' ? remote.value : undefined;
	if (first.status !== 'passed') return first;
	const second =
		primary &&
		(primary.timedOut || [0, shardFailure, shardTimeout].includes(primary.exitCode ?? -1))
			? {
					...primary,
					status: primary.exitCode === shardTimeout ? ('timeout' as const) : primary.status
				}
			: await runners.local(unitShard(check, 2));
	return {
		...second,
		durationMs: performance.now() - started,
		shardLogs: [first.log.path, primary?.log.path, second.log.path].filter(
			(path, i, all): path is string => !!path && all.indexOf(path) === i
		)
	};
}

function canDispatch(candidate: CandidateTree, check: SharedCheck): boolean {
	return (
		process.platform === 'darwin' &&
		isRootUnitCheck(check) &&
		!check.command.some((arg) => arg.startsWith('--shard=')) &&
		Number(process.env.TRACKER_RUN_ID) > 0 &&
		allowsE2e() &&
		candidate.commit === candidate.base &&
		trustedCheckRemote(candidate.repo) &&
		primaryFits()
	);
}

function primaryFits(): boolean {
	const placement = spawnSync(tracker, ['place', '--kind', 'build', '--json'], {
		encoding: 'utf8',
		timeout: 2_500,
		maxBuffer: 64 * 1024,
		stdio: ['ignore', 'pipe', 'ignore']
	});
	try {
		const result = JSON.parse(placement.stdout) as TrackerPlacement;
		return (
			placement.status === 0 && result.ranked.some(({ node, fits }) => node === primary && fits)
		);
	} catch {
		return false;
	}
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
		timeoutMs: (check.timeoutMs ?? 600_000) + 900_000,
		log: join(snapshot.queue.home, 'logs', `primary-unit-${randomUUID()}.log`),
		maxLogBytes: 2 * 1024 * 1024
	});
}

export function primaryShardBootstrap({ commit, tree }: CandidateTree): string {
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
			JSON.parse(readFileSync(join(homedir(), '.config/harness/tracker.json'), 'utf8')).node ===
				'harbor-mbp-2' &&
			readFileSync(join(home, 'linux-worker'), 'utf8').trim() === 'dcnuc3'
		);
	} catch {
		return false;
	}
}

export async function runNuc(
	home: string,
	{ base, commit, tree, signature }: CandidateTree & { signature: string },
	nonce: string,
	signal: AbortSignal
) {
	const job = [base, commit, tree, nonce, signature];
	if (!validNucJob(job)) return undefined;
	const command =
		[
			'cd "$HOME/.local/state/harness/shared-checks/linux-runtime" || exit 75',
			'export PATH="$HOME/.local/bin:$HOME/.bun/bin:$HOME/.cargo/bin:$PATH"',
			'exec /usr/bin/flock -n -F ../linux-worker.lock /usr/bin/timeout -k 10 900 bun scripts/shared-checks/checkPrimaryShard.ts --nuc'
		].join('\n') +
		' ' +
		job.join(' ');
	const result = await runIsolated({
		command: tracker,
		args: [
			'host-work',
			'ssh',
			'dcnuc3',
			'--',
			'/usr/bin/ssh',
			'-tt',
			'-q',
			'-o',
			'BatchMode=yes',
			'-o',
			'StrictHostKeyChecking=yes',
			'-o',
			'ConnectTimeout=5',
			'-o',
			'ForwardAgent=no',
			'--',
			'dcnuc3',
			command
		],
		cwd: home,
		env: process.env,
		signal,
		timeoutMs: 930_000,
		log: join(home, 'logs', 'nuc-' + nonce + '.log'),
		maxLogBytes: 4096
	});
	return result.status === 'passed' ? readFileSync(result.log.path, 'utf8').trim() : undefined;
}
