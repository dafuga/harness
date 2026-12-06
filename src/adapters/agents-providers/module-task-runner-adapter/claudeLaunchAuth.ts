// @harness-uid u_rw64iex44n
import { spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, readFileSync, statSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { delimiter, isAbsolute, join, resolve } from 'node:path';

type Environment = Record<string, string | undefined>;

const nonEmpty = (value?: string) => (value === '' ? undefined : value);

/**
 * The account this process runs as, asked of the OS via `id -un`.
 * Bun's `os.userInfo()` reads `$USER` and falls back to `"unknown"` when unset.
 */
export function systemAccountName(): string | undefined {
	const asked = spawnSync('id', ['-un'], {
		encoding: 'utf8',
		timeout: 5000,
		env: { PATH: '/usr/bin:/bin' }
	});
	const name = asked.status === 0 ? asked.stdout.trim() : '';
	if (name || process.versions.bun) return name || undefined;
	try {
		return userInfo().username || undefined;
	} catch {
		return undefined;
	}
}

/** Resolve USER and LOGNAME for macOS Keychain lookup without guessing. */
export function claudeUserIdentity(
	env: Environment,
	account: () => string | undefined = systemAccountName
): { USER?: string; LOGNAME?: string } {
	const user = nonEmpty(env.USER) ?? nonEmpty(env.LOGNAME) ?? account();
	return user ? { USER: user, LOGNAME: nonEmpty(env.LOGNAME) ?? user } : {};
}

function claudeHomeDirectory(env: Environment, user: string | undefined): string | undefined {
	const given = nonEmpty(env.HOME);
	if (!given) return nonEmpty(homedir());
	if (
		env.HARNESS_TRACKER_CONFIG &&
		user &&
		process.platform === 'darwin' &&
		given.includes('tracker-native') &&
		!existsSync(join(given, '.claude.json'))
	) {
		const accountHome = join('/Users', user);
		if (ownedDirectoryWithClaudeState(accountHome)) return accountHome;
	}
	return given;
}

function ownedDirectoryWithClaudeState(directory: string): boolean {
	try {
		return (
			statSync(directory).uid === process.getuid?.() && existsSync(join(directory, '.claude.json'))
		);
	} catch {
		return false;
	}
}

function isDefaultClaudeConfigDir(value: string, home: string | undefined): boolean {
	if (!home) return false;
	return resolve(value) === resolve(join(home, '.claude'));
}

/**
 * Apply the credential environment Claude CLI expects on macOS and Linux:
 * - real OS USER and LOGNAME for macOS Keychain lookup
 * - real user HOME when unset or isolated by a tracker Codex profile
 * - omit CLAUDE_CONFIG_DIR when it equals $HOME/.claude (setting it breaks macOS Keychain lookup)
 */
export function applyClaudeAuthEnvironment(source: Environment, target: Environment): Environment {
	const identity = claudeUserIdentity(source);
	const home = claudeHomeDirectory(source, identity.USER);
	if (home) target.HOME = home;
	if (identity.USER) target.USER = identity.USER;
	if (identity.LOGNAME) target.LOGNAME = identity.LOGNAME;
	const configDir = nonEmpty(source.CLAUDE_CONFIG_DIR);
	if (configDir && !isDefaultClaudeConfigDir(configDir, home)) {
		target.CLAUDE_CONFIG_DIR = configDir;
	} else {
		delete target.CLAUDE_CONFIG_DIR;
	}
	return target;
}

function isExecutableFile(path: string): boolean {
	try {
		const stat = statSync(path);
		if (!stat.isFile()) return false;
		accessSync(path, constants.X_OK);
		return true;
	} catch {
		return false;
	}
}

function findOnPath(name: string, pathEnv: string | undefined): string | undefined {
	if (!pathEnv) return undefined;
	for (const entry of pathEnv.split(delimiter)) {
		if (!entry) continue;
		const candidate = join(entry, name);
		if (isExecutableFile(candidate)) return candidate;
	}
	return undefined;
}

function matchesDefaultConfigExport(script: string, home: string | undefined): boolean {
	const match = /^\s*(?:export\s+)?CLAUDE_CONFIG_DIR=(['"]?)(.+?)\1\s*$/m.exec(script);
	if (!match) return false;
	const value = match[2].trim();
	if (/^\$(?:HOME|\{HOME\})\/\.claude\/?$/.test(value)) return true;
	return isDefaultClaudeConfigDir(value, home);
}

function unwrapDefaultConfigDirWrapper(candidate: string, home: string | undefined): string {
	try {
		const stat = statSync(candidate);
		if (!stat.isFile() || stat.size > 4096) return candidate;
		const text = readFileSync(candidate, 'utf8');
		if (!text.startsWith('#!') || !matchesDefaultConfigExport(text, home)) return candidate;
		const execMatch = /^\s*exec\s+(['"]?)(\/[^'"\s]+)\1\s+"\$@"\s*$/m.exec(text);
		const target = execMatch?.[2];
		return target && isAbsolute(target) && isExecutableFile(target) ? target : candidate;
	} catch {
		return candidate;
	}
}

/**
 * Resolve `claude` to the real executable, bypassing tracker-native wrapper scripts that export
 * `CLAUDE_CONFIG_DIR=$HOME/.claude` (which breaks macOS Keychain auth), and falling back to
 * `$HOME/.local/bin/claude` when `claude` is absent from PATH.
 */
export function resolveClaudeExecutable(executable: string, env: Environment): string {
	if (executable !== 'claude') return executable;
	const home = nonEmpty(env.HOME);
	const found = findOnPath('claude', env.PATH);
	if (found) return unwrapDefaultConfigDirWrapper(found, home);
	const fallback = home ? join(home, '.local/bin/claude') : undefined;
	return fallback && isExecutableFile(fallback) ? fallback : executable;
}
