// @harness-uid u_57yjtsh3k2
import { homedir } from 'node:os';
import { runTrackerHostCommand } from '../tracker-host-process-adapter/trackerHostCommand';
import { TrackerHostProcessError } from '../tracker-host-process-adapter/TrackerHostProcessError';

/** Git with the owner's credentials for remote reads, and with repository hooks disabled. */
export function trackerWorktreeGit(
	directory: string,
	args: string[],
	signal: AbortSignal,
	options: { input?: string; timeoutMs?: number } = {}
): Promise<{ stdout: string; stderr: string; code: number }> {
	const socket = process.env.SSH_AUTH_SOCK;
	return runTrackerHostCommand(
		'/usr/bin/git',
		['-C', directory, '-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', ...args],
		signal,
		{
			...options,
			maxBuffer: 32 * 1024 * 1024,
			environment: {
				HOME: homedir(),
				GIT_TERMINAL_PROMPT: '0',
				...(socket && { SSH_AUTH_SOCK: socket })
			}
		}
	);
}

/** The command's output; any failure rejects, so an unread answer never releases a checkout. */
export async function readTrackerWorktreeGit(
	directory: string,
	args: string[],
	signal: AbortSignal,
	input?: string
): Promise<string> {
	const result = await trackerWorktreeGit(directory, args, signal, { input });
	// Git's stderr can quote a remote address, so only the subcommand is reported.
	if (result.code !== 0) throw new TrackerHostProcessError(`Tracker could not read git ${args[0]}`);
	return result.stdout;
}
