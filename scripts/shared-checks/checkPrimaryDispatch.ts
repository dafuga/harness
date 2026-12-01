// @harness-uid u_sbz3zzk4fx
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
import { allowsE2e, backgroundArguments } from './checkScheduling';
import { isRootUnitCheck } from './checkUnitWorkers';
import type { CandidateTree, SharedCheck } from './sharedCheck.types';

const primary = 'daniel-primary-mbp';
const tracker = join(homedir(), '.local', 'bin', 'tracker');
const unitFailure = 66;
const unitTimeout = 124;

export async function runUnitAcrossHosts(
	snapshot: CheckSnapshot,
	check: SharedCheck,
	local: (check: SharedCheck) => Promise<IsolatedResult>
): Promise<IsolatedResult & { shardLogs?: string[] }> {
	if (!canDispatch(snapshot.candidate, check)) return await local(check);
	return await runPreferredUnitCheck(check, snapshot.signal, {
		local,
		primary: () => runPrimaryUnit(snapshot, check)
	});
}

export async function runPreferredUnitCheck(
	check: SharedCheck,
	signal: AbortSignal,
	runners: {
		local: (check: SharedCheck) => Promise<IsolatedResult>;
		primary: () => Promise<IsolatedResult>;
	}
): Promise<IsolatedResult & { shardLogs?: string[] }> {
	const started = performance.now();
	const primary = await runners.primary().catch(() => undefined);
	signal.throwIfAborted();
	if (
		primary &&
		(primary.timedOut || [0, unitFailure, unitTimeout].includes(primary.exitCode ?? -1))
	) {
		return {
			...primary,
			status: primary.exitCode === unitTimeout ? 'timeout' : primary.status,
			shardLogs: [primary.log.path]
		};
	}
	const local = await runners.local(check);
	return {
		...local,
		durationMs: performance.now() - started,
		shardLogs: [...(primary ? [primary.log.path] : []), local.log.path]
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

function runPrimaryUnit(snapshot: CheckSnapshot, check: SharedCheck) {
	const command = primaryUnitBootstrap(snapshot.candidate);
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

export function primaryUnitBootstrap(candidate: CandidateTree): string {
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
		'scratch="$(mktemp -d "${TMPDIR:-/tmp}/harness-primary-unit.XXXXXX")" || exit 75',
		'cleanup() { cd /; git -C "$repo" worktree remove --force "$scratch/checkout" 2>/dev/null; rmdir "$scratch"; }',
		'trap cleanup EXIT',
		"trap 'exit 130' HUP INT TERM",
		`git -C "$repo" worktree add -q --detach "$scratch/checkout" '${commit}' || exit 75`,
		'cd "$scratch/checkout" || exit 75',
		'[ -f scripts/shared-checks/checkPrimaryUnit.ts ] || exit 75',
		`bun scripts/shared-checks/checkPrimaryUnit.ts '${commit}' '${tree}'`
	].join('\n');
}
