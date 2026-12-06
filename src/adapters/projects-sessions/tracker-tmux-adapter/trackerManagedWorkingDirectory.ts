// @harness-uid u_uaeavhckin
import { realpathSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { runTrackerHostCommand } from '../tracker-host-process-adapter/trackerHostCommand';
import type { TrackerHostStartRequest } from '../../../services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';

/**
 * Create a detached checkout for the attempt from the freshly fetched origin default. The ops
 * workdir, a macOS directory outside git and a macOS route with `worktree: false` run in place.
 * Any other git failure rejects the launch.
 */
export async function prepareTrackerWorkingDirectory(
	directory: string,
	input: TrackerHostStartRequest,
	signal: AbortSignal
): Promise<string | { failure: string }> {
	const source = realpathSync('workdir' in input ? input.workdir : input.repo);
	if (!statSync(source).isDirectory()) return { failure: `${source} is not a directory` };
	if ('workdir' in input) return source;
	const native = input.backend === 'native';
	if (native && input.worktree === false) return source;
	if (native && (await outsideGit(source, signal))) return source;
	const revision = await fetchOriginDefaultCommit(source, signal);
	if (typeof revision !== 'string') return revision;
	const worktree = join(directory, 'worktree');
	const git = await runTrackerHostCommand(
		'/usr/bin/git',
		[
			'-C',
			source,
			'-c',
			'core.hooksPath=/dev/null',
			'worktree',
			'add',
			'--detach',
			worktree,
			revision
		],
		signal,
		{
			environment: {
				PATH: '/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin',
				GIT_TERMINAL_PROMPT: '0'
			}
		}
	);
	return git.code === 0
		? worktree
		: { failure: `could not create a worktree of ${source}: ${git.stderr}` };
}

async function fetchOriginDefaultCommit(
	source: string,
	signal: AbortSignal
): Promise<string | { failure: string }> {
	const options = { environment: { GIT_TERMINAL_PROMPT: '0' } };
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
	return runTrackerHostCommand('/usr/bin/git', ['-C', source, ...args], signal);
}
