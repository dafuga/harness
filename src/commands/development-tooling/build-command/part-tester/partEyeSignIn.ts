// @harness-uid u_kw7hf3onif
import { spawn } from 'node:child_process';
import {
	applyClaudeAuthEnvironment,
	claudeUserIdentity,
	resolveClaudeExecutable,
	systemAccountName
} from '../../../../adapters/agents-providers/module-task-runner-adapter/claudeLaunchAuth';

type Environment = Record<string, string | undefined>;

/**
 * The sign-in a reviewer's process is given: USER and LOGNAME, and nothing else. On a Mac the
 * Claude CLI finds its saved sign-in by the user name in USER and answers as signed out without
 * it. A session a launcher started may name no user: the name is then the operating system's
 * for the account this process runs as, never a guess. Every path that runs the eye review
 * takes the two names from here, so none can leave them out.
 */
export function reviewerSignIn(
	env: Environment,
	account: () => string | undefined = systemAccountName
): { USER?: string; LOGNAME?: string } {
	return claudeUserIdentity(env, account);
}

/**
 * Name the user in this process before a review: the model runner starts the reviewer's Claude
 * CLI from this process's environment. Only a name that is absent is filled in.
 */
export function signInProcess(env: Environment = process.env): void {
	Object.assign(env, reviewerSignIn(env));
}

const askMs = 20_000;

/**
 * Whether the Claude CLI a review would run is signed in: asked of the CLI itself, with the
 * sign-in a reviewer has and no model call. Only its yes or no is read; nothing else of its
 * answer is kept or printed. Nothing when the CLI cannot be asked.
 */
export function claudeSignedIn(env: Environment = process.env): Promise<boolean | undefined> {
	const { PATH, HOME, TMPDIR } = env;
	const given = applyClaudeAuthEnvironment(env, { PATH, HOME, TMPDIR });
	const executable = resolveClaudeExecutable('claude', given);
	return new Promise((resolve) => {
		const child = spawn(executable, ['auth', 'status'], {
			...{ env: given, timeout: askMs },
			stdio: ['ignore', 'pipe', 'ignore']
		});
		let said = '';
		child.stdout.on('data', (chunk) => (said += String(chunk).slice(0, 4000)));
		child.once('error', () => resolve(undefined));
		child.once('close', () => {
			const answer = /"loggedIn"\s*:\s*(true|false)/.exec(said)?.[1];
			resolve(answer === undefined ? undefined : answer === 'true');
		});
	});
}
