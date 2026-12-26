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
	const active = activeAccount(output);
	const identity = ghAccountPattern.exec(active)?.[1]?.trim();
	const rawScopes = ghScopesPattern.exec(active)?.[1];
	const scopes = rawScopes
		? rawScopes
				.split(',')
				.map((part) => part.replace(/['"`]/g, '').trim().toLowerCase())
				.filter(Boolean)
		: undefined;
	return { ...(identity && { identity }), ...(scopes?.length && { scopes }) };
}

function activeAccount(output: string): string {
	const accounts = output
		.split(/(?=Logged in to github\.com account )/i)
		.filter((part) => ghAccountPattern.test(part));
	return (
		accounts.find((part) => /Active account: true/i.test(part)) ??
		(accounts.length === 1 && !/Active account: false/i.test(accounts[0]) ? accounts[0] : '')
	);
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
	} catch {
		return undefined;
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
		args: ['-C', repoPath, 'remote', 'get-url', '--push', '--all', 'origin'],
		env: deps.env,
		timeoutMs: deps.timeoutMs
	});
	return pushUrl;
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

	const env = probeEnv(options.env, options.ghConfigDir);
	const timeoutMs = options.timeoutMs ?? 5000;
	const url = await resolvePushRemote(repoPath, { exec, git, env, timeoutMs });
	if (!url) return undefined;
	const repo = parseGithubRepoSlug(url);
	if (!repo) return undefined;
	const helper = /^https:\/\/github\.com\//i.test(url)
		? await tryExec(exec, {
				executable: git,
				args: ['-C', repoPath, 'config', '--get-urlmatch', 'credential.helper', url],
				env,
				timeoutMs
			})
		: undefined;
	const isAppHelper = appCredentialPattern.test(helper ?? '');
	if (!knownHelper(helper, isAppHelper)) return classifyWorkflowPush({ repo, isAppHelper: false });
	return probeAccount(repo, isAppHelper, options, { exec, env, timeoutMs });
}

function knownHelper(helper: string | undefined, isAppHelper: boolean) {
	return isAppHelper || /^!(?:[^\s]*\/)?gh auth git-credential$/.test(helper ?? '');
}

async function probeAccount(
	repo: string,
	isAppHelper: boolean,
	options: WorkflowPushProbeOptions,
	deps: {
		exec: WorkflowPushExec;

		env: Record<string, string | undefined>;
		timeoutMs: number;
	}
) {
	const { exec, env, timeoutMs } = deps;
	const gh = options.ghExecutable ?? 'gh';
	const ghOut = await tryExec(exec, {
		executable: gh,
		args: ['auth', 'status', '--active', '--hostname', 'github.com'],
		env,
		timeoutMs
	});
	const { identity, scopes } = parseGhAuthStatus(ghOut ?? '');
	if (isAppHelper) return classifyWorkflowPush({ repo, identity, isAppHelper });
	if (!options.trustedMetadata?.[repo] && scopes?.includes('workflow')) {
		const push = await tryExec(exec, {
			executable: gh,
			args: ['api', 'repos/' + repo, '--jq', '.permissions.push'],
			env,
			timeoutMs
		});
		if (push !== 'true') return classifyWorkflowPush({ repo, identity, isAppHelper });
	}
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
