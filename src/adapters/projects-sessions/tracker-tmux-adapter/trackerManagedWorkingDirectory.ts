// @harness-uid u_uaeavhckin
import { mkdirSync, realpathSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { runTrackerHostCommand } from '../tracker-host-process-adapter/trackerHostCommand';
import type { TrackerHostStartRequest } from '../../../services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import type { TrackerCheckoutSpec } from '../../../utils/projects-sessions/trackerCheckout.types';
import { withTrackerCheckoutGate } from './trackerCheckoutGate';

const gitEnv = {
	environment: {
		PATH: '/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin',
		GIT_TERMINAL_PROMPT: '0'
	},
	phase: 'checkout' as const
};

/**
 * Prepare the attempt's working directory: an empty private workspace for `checkout: none`,
 * in-place for ops/non-git/`worktree: false`, or a serialized detached (full or sparse) worktree.
 */
export async function prepareTrackerWorkingDirectory(
	directory: string,
	input: TrackerHostStartRequest,
	signal: AbortSignal
): Promise<string | { failure: string }> {
	if (input.checkout?.mode === 'none') {
		const workspace = join(directory, 'workspace');
		mkdirSync(workspace, { mode: 0o700 });
		return workspace;
	}
	const source = realpathSync('workdir' in input ? input.workdir : input.repo);
	if (!statSync(source).isDirectory()) return { failure: `${source} is not a directory` };
	if ('workdir' in input) return source;
	const native = input.backend === 'native';
	if (native && input.worktree === false) return source;
	if (native && (await outsideGit(source, signal))) return source;
	return withTrackerCheckoutGate(dirname(directory), signal, () =>
		createWorktree(directory, source, input.checkout, signal)
	);
}

async function createWorktree(
	directory: string,
	source: string,
	checkout: TrackerCheckoutSpec | undefined,
	signal: AbortSignal
): Promise<string | { failure: string }> {
	const revision = await fetchOriginDefaultCommit(source, signal);
	if (typeof revision !== 'string') return revision;
	const worktree = join(directory, 'worktree');
	const sparse = checkout?.mode === 'sparse' ? checkout.paths : undefined;
	const addArgs = [
		'-C',
		source,
		'-c',
		'core.hooksPath=/dev/null',
		'worktree',
		'add',
		'--detach',
		...(sparse ? ['--no-checkout'] : []),
		worktree,
		revision
	];
	const git = await runTrackerHostCommand('/usr/bin/git', addArgs, signal, gitEnv);
	if (git.code !== 0) return { failure: `could not create a worktree of ${source}: ${git.stderr}` };
	if (!sparse) return worktree;
	return applySparseCheckout({ source, worktree, revision, paths: sparse }, signal);
}

async function applySparseCheckout(
	{
		source,
		worktree,
		revision,
		paths
	}: { source: string; worktree: string; revision: string; paths: readonly string[] },
	signal: AbortSignal
): Promise<string | { failure: string }> {
	const steps: string[][] = [
		['-C', worktree, 'sparse-checkout', 'init', '--no-cone'],
		['-C', worktree, 'sparse-checkout', 'set', '--no-cone', '--', ...paths.map((p) => `/${p}`)],
		['-C', worktree, '-c', 'core.hooksPath=/dev/null', 'checkout', '--detach', revision]
	];
	try {
		for (const args of steps) {
			const result = await runTrackerHostCommand('/usr/bin/git', args, signal, gitEnv);
			if (result.code !== 0) {
				await removePartialWorktree(source, worktree);
				return {
					failure: `could not configure sparse worktree of ${source}: ${result.stderr}`
				};
			}
		}
		return worktree;
	} catch (error) {
		await removePartialWorktree(source, worktree);
		throw error;
	}
}

async function removePartialWorktree(source: string, worktree: string) {
	await runTrackerHostCommand(
		'/usr/bin/git',
		['-C', source, 'worktree', 'remove', '--force', worktree],
		AbortSignal.timeout(10_000),
		gitEnv
	).catch(() => undefined);
}

async function fetchOriginDefaultCommit(
	source: string,
	signal: AbortSignal
): Promise<string | { failure: string }> {
	const options = { environment: { GIT_TERMINAL_PROMPT: '0' }, phase: 'checkout' as const };
	const advertised = await runTrackerHostCommand(
		'/usr/bin/git',
		['-C', source, 'ls-remote', '--exit-code', 'origin', 'HEAD'],
		signal,
		options
	);
	if (advertised.code !== 0)
		return {
			failure: `could not create a worktree of ${source}: could not resolve origin HEAD: ${advertised.stderr}`
		};
	const revision = /^(?<commit>[a-f0-9]{40}|[a-f0-9]{64})\tHEAD$/m.exec(advertised.stdout)?.groups
		?.commit;
	if (!revision)
		return {
			failure: `could not create a worktree of ${source}: origin HEAD did not advertise a commit`
		};

	// Pin this attempt without sharing FETCH_HEAD or moving any refs in the source repository.
	const fetched = await runTrackerHostCommand(
		'/usr/bin/git',
		[
			'-C',
			source,
			'fetch',
			'--no-tags',
			'--no-recurse-submodules',
			'--no-auto-maintenance',
			'--no-write-fetch-head',
			'--refmap=',
			'origin',
			revision
		],
		signal,
		options
	);
	return fetched.code === 0
		? revision
		: {
				failure: `could not create a worktree of ${source}: could not fetch origin HEAD ${revision}: ${fetched.stderr}`
			};
}

// Only git's own "not a git repository" answer counts, for a directory with no .git of its own.
async function outsideGit(source: string, signal: AbortSignal) {
	if (statSync(join(source, '.git'), { throwIfNoEntry: false })) return false;
	const probe = await trackerGit(source, ['rev-parse', '--git-dir'], signal);
	return probe.code === 128 && probe.stderr.includes('not a git repository');
}

function trackerGit(source: string, args: string[], signal: AbortSignal) {
	return runTrackerHostCommand('/usr/bin/git', ['-C', source, ...args], signal, {
		phase: 'checkout'
	});
}
