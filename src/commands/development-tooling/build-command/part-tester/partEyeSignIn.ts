// @harness-uid u_kw7hf3onif
import { spawn, spawnSync } from 'node:child_process';
import { userInfo } from 'node:os';

type Environment = Record<string, string | undefined>;

/**
 * The account this process runs as, asked of the operating system itself: `id` names the user
 * of this process from the system's own records. `os.userInfo()` is asked only outside Bun:
 * Bun answers it from USER and calls a user it is not told "unknown", which is a guess. None
 * when the system names none.
 */
function accountName(): string | undefined {
	const options = { encoding: 'utf8' as const, timeout: 5000, env: { PATH: '/usr/bin:/bin' } };
	const asked = spawnSync('id', ['-un'], options);
	const name = asked.status === 0 ? asked.stdout.trim() : '';
	if (name || process.versions.bun) return name || undefined;
	try {
		return userInfo().username || undefined;
	} catch {
		return undefined;
	}
}

/** A variable that is set to nothing names nobody. */
const named = (value?: string) => (value === '' ? undefined : value);

/**
 * The sign-in a reviewer's process is given: USER and LOGNAME, and nothing else. On a Mac the
 * Claude CLI finds its saved sign-in by the user name in USER and answers as signed out without
 * it. A session a launcher started may name no user: the name is then the operating system's
 * for the account this process runs as, never a guess. Every path that runs the eye review
 * takes the two names from here, so none can leave them out.
 */
export function reviewerSignIn(
	env: Environment,
	account: () => string | undefined = accountName
): { USER?: string; LOGNAME?: string } {
	const user = named(env.USER) ?? named(env.LOGNAME) ?? account();
	return user ? { USER: user, LOGNAME: named(env.LOGNAME) ?? user } : {};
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
	const given = { PATH, HOME, TMPDIR, ...reviewerSignIn(env) };
	return new Promise((resolve) => {
		const child = spawn('claude', ['auth', 'status'], {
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
