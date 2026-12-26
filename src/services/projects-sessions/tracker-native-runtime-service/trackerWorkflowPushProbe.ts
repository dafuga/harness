// @harness-uid u_bl6xl2h4a3
import { execFile } from 'node:child_process';
import { classifyWorkflowPush } from './trackerWorkflowPushClassify';
import type {
	WorkflowPushAuthEntry,
	WorkflowPushExec,
	WorkflowPushProbeOptions,
	WorkflowPushProbeResult
} from './trackerWorkflowPushProbe.types';

export type * from './trackerWorkflowPushProbe.types';

const githubRemotePattern =
	/^(?:git@github\.com:|https?:\/\/(?:[^@\s/]+@)?github\.com\/|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i;
const appCredentialPattern = /github[-_.]?app|app[-_.]?credential/i;
const ghAccountPattern = /Logged in to github\.com account ([^\s(]+)/i;
const ghScopesPattern = /Token scopes:\s*(.+)$/im;

/** @pure Parse a GitHub `owner/repo` slug (lowercase) from a git remote URL. */
export function parseGithubRepoSlug(remoteUrl: string): string | undefined {
	return githubRemotePattern.exec(remoteUrl.trim())?.[1]?.toLowerCase();
}

/** @pure Extract active GitHub login and OAuth scopes from `gh auth status` without reading tokens. */
export function parseGhAuthStatus(output: string): { identity?: string; scopes?: string[] } {
	const identity = ghAccountPattern.exec(output)?.[1]?.trim();
	const rawScopes = ghScopesPattern.exec(output)?.[1];
	const scopes = rawScopes
		? rawScopes
				.split(',')
				.map((part) => part.replace(/['"`]/g, '').trim().toLowerCase())
				.filter(Boolean)
		: undefined;
	return { ...(identity && { identity }), ...(scopes?.length && { scopes }) };
}

function probeEnv(
	env?: Readonly<Record<string, string | undefined>>,
	ghConfigDir?: string
): Record<string, string | undefined> {
	return {
		PATH: env?.PATH ?? process.env.PATH,
		HOME: env?.HOME ?? process.env.HOME,
		...(ghConfigDir ? { GH_CONFIG_DIR: ghConfigDir } : {}),
		GH_PROMPT_DISABLED: '1',
		GIT_TERMINAL_PROMPT: '0'
	};
}

function defaultExec(input: Parameters<WorkflowPushExec>[0]): Promise<string> {
	return new Promise((resolve, reject) => {
		execFile(
			input.executable,
			[...input.args],
			{ env: input.env, timeout: input.timeoutMs, encoding: 'utf8', maxBuffer: 65536 },
			(error, stdout, stderr) => {
				if (error) reject(Object.assign(error, stderr ? { stderr } : {}));
				else resolve(`${stdout}${stderr ? `\n${stderr}` : ''}`);
			}
		);
	});
}

async function tryExec(
	exec: WorkflowPushExec,
	input: Parameters<WorkflowPushExec>[0]
): Promise<string | undefined> {
	try {
		return (await exec(input)).trim();
	} catch (error) {
		const { stdout, stderr } = error as { stdout?: unknown; stderr?: unknown };
		const combined = [stdout, stderr].filter((v): v is string => typeof v === 'string').join('\n');
		return combined.trim() || undefined;
	}
}

async function resolvePushRemote(
	repoPath: string,
	deps: {
		exec: WorkflowPushExec;
		git: string;
		env: Record<string, string | undefined>;
		timeoutMs: number;
	}
): Promise<string | undefined> {
	const pushUrl = await tryExec(deps.exec, {
		executable: deps.git,
		args: ['-C', repoPath, 'remote', 'get-url', '--push', 'origin'],
		env: deps.env,
		timeoutMs: deps.timeoutMs
	});
	const url =
		pushUrl ??
		(await tryExec(deps.exec, {
			executable: deps.git,
			args: ['-C', repoPath, 'remote', 'get-url', 'origin'],
			env: deps.env,
			timeoutMs: deps.timeoutMs
		}));
	return url ? parseGithubRepoSlug(url) : undefined;
}

async function hasGithubAppCredentialHelper(
	repoPath: string,
	repo: string,
	deps: {
		exec: WorkflowPushExec;
		git: string;
		env: Record<string, string | undefined>;
		timeoutMs: number;
	}
): Promise<boolean> {
	const keys = [
		`credential.https://github.com/${repo}.helper`,
		`credential.https://github.com/${repo}.git.helper`,
		'credential.https://github.com.helper'
	];
	for (const key of keys) {
		const out = await tryExec(deps.exec, {
			executable: deps.git,
			args: ['-C', repoPath, 'config', '--get-all', key],
			env: deps.env,
			timeoutMs: deps.timeoutMs
		});
		if (out && appCredentialPattern.test(out)) return true;
	}
	return false;
}

/**
 * Read-only workflow-file push authorization probe for a single repository checkout.
 * Never executes `git push`, never broadens credentials, and never reads or returns tokens.
 */
export async function probeRepositoryWorkflowPush(
	repoPath: string,
	options: WorkflowPushProbeOptions = {}
): Promise<WorkflowPushAuthEntry | undefined> {
	const exec = options.exec ?? defaultExec;
	const git = options.gitExecutable ?? 'git';
	const gh = options.ghExecutable ?? 'gh';
	const env = probeEnv(options.env, options.ghConfigDir);
	const timeoutMs = options.timeoutMs ?? 5000;
	const repo = await resolvePushRemote(repoPath, { exec, git, env, timeoutMs });
	if (!repo) return undefined;
	const [isAppHelper, ghOut] = await Promise.all([
		hasGithubAppCredentialHelper(repoPath, repo, { exec, git, env, timeoutMs }),
		tryExec(exec, {
			executable: gh,
			args: ['auth', 'status', '--hostname', 'github.com'],
			env,
			timeoutMs
		})
	]);
	const { identity, scopes } = parseGhAuthStatus(ghOut ?? '');
	return classifyWorkflowPush({
		repo,
		identity,
		scopes,
		isAppHelper,
		trusted: options.trustedMetadata
	});
}

/** Probe all configured repositories on this host (read-only). */
export async function probeHostWorkflowPush(
	repositories: ReadonlyMap<
		string,
		{ repo: string; github?: { executable: string; configDirectory: string } }
	>,
	options: WorkflowPushProbeOptions = {}
): Promise<WorkflowPushProbeResult> {
	const entries: Record<string, WorkflowPushAuthEntry> = {};
	const projectRepos: Record<string, string> = {};
	await Promise.all(
		[...repositories.entries()].map(async ([project, route]) => {
			const entry = await probeRepositoryWorkflowPush(route.repo, {
				...options,
				...(route.github
					? { ghExecutable: route.github.executable, ghConfigDir: route.github.configDirectory }
					: {})
			});
			if (!entry) return;
			projectRepos[project.toLowerCase()] = entry.repo;
			entries[entry.repo] = entry;
		})
	);
	return { repositories: entries, projectRepos };
}
