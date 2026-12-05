// @harness-uid u_fyf7e7kyi5
import { runTrackerHostCommand } from '../tracker-host-process-adapter/trackerHostCommand';
import type { ClaudeStartupFailure } from '../../../services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import type { TrackerManagedCommand } from './trackerManagedHostLauncher.types';
import { trackerManagedProviderEnvironment } from './trackerManagedProviderCommands';

const claudeSignInError =
	/not logged in|please run \/login|oauth.*expired|session expired|authentication/i;

/** Checks whether the Claude CLI is authenticated and warm-startable before launch. */
export async function trackerClaudeAuthProblem(
	trackerBin: string,
	command: TrackerManagedCommand,
	signal: AbortSignal
): Promise<ClaudeStartupFailure | undefined> {
	const environment = trackerManagedProviderEnvironment(trackerBin, command);
	try {
		const { code, stdout } = await runTrackerHostCommand(
			command.argv[0],
			['auth', 'status'],
			AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
			{ environment }
		);
		const status = JSON.parse(stdout);
		if (code === 1 && status?.loggedIn === false) return 'claude-sign-in';
		if (code !== 0 || status?.loggedIn !== true) return 'claude-auth-unverified';
		return await trackerClaudeWarmupProblem(command.argv[0], environment, signal);
	} catch {
		signal.throwIfAborted();
	}
	return 'claude-auth-unverified';
}

async function trackerClaudeWarmupProblem(
	executable: string,
	environment: Record<string, string>,
	signal: AbortSignal
): Promise<ClaudeStartupFailure | undefined> {
	const { code, stdout, stderr } = await runTrackerHostCommand(
		executable,
		['-p', 'warm-up', '--no-session-persistence', '--tools', '', '--model', 'haiku'],
		AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
		{ environment }
	);
	if (code === 0) return undefined;
	return claudeSignInError.test(`${stdout}\n${stderr}`)
		? 'claude-sign-in'
		: 'claude-auth-unverified';
}
