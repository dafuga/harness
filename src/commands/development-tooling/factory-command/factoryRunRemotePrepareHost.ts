import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import type { RemoteBuildHostExec } from './factoryRunRemoteBuildHost.types';
import {
	assertExpectedFullCommit,
	assertSafeRemoteBuildHost,
	assertSafeRemoteBuildRepoDir,
	buildHostWorkSshArgv,
	buildRemoteHostIdentityGuardLines,
	buildSafeRemoteBuildRsyncArgv,
	REMOTE_BUILD_CLI_ENTRY,
	REMOTE_BUILD_DEFAULT_REPO_DIR,
	REMOTE_BUILD_STAGE_ROOT,
	requireHostWorkLeaseRunId
} from './factoryRunRemoteBuildHostSafety';
import { runTrackerHostWorkWithRetry } from './factoryRunTrackerRetry';
import { uiPartTransportQuoted } from './factoryRunUiPartTransport';

const quoted = uiPartTransportQuoted;

export interface PrepareRemoteBuildHostOptions {
	host: string;
	commit: string;
	remoteRepoDir?: string;
	referenceRepoDir?: string;
	dryRun?: boolean;
	skipInstall?: boolean;
	cwd?: string;
	env?: Record<string, string | undefined>;
	exec?: RemoteBuildHostExec;
	retryDelaysMs?: readonly number[];
	sleep?: (ms: number) => Promise<void>;
}

export interface PrepareRemoteBuildHostResult {
	ok: boolean;
	dryRun: boolean;
	host: string;
	ranOn?: string;
	commit: string;
	remoteRepoDir: string;
	referenceRepoDir: string;
	bundleTransferred: boolean;
	updatedExisting: boolean;
	plannedWrites: string[];
}

function defaultExec(): RemoteBuildHostExec {
	const bounded = new BoundedCommandAdapter();
	return (program, args, opts) =>
		bounded.run(program, args, {
			cwd: opts.cwd,
			env: opts.env,
			timeoutMs: opts.timeoutMs,
			maxBuffer: 16 * 1024 * 1024,
			signal: opts.signal
		});
}

function hasLocalCommit(cwd: string, commit: string): boolean {
	try {
		execFileSync('git', ['-C', cwd, 'cat-file', '-e', `${commit}^{commit}`], { stdio: 'ignore' });
		return true;
	} catch {
		return false;
	}
}

/** Build the read-only inspect script to see what commits MB2 already has (exit 97 on wrong host). */
export function buildPrepareInspectScript(
	host: string,
	remoteRepoDir: string,
	referenceRepoDir: string,
	commit: string
): string {
	const lines = [
		'set -u',
		...buildRemoteHostIdentityGuardLines(host),
		`REPO_DIR="$HOME/${remoteRepoDir}"`,
		`REF_DIR="$HOME/${referenceRepoDir}"`,
		'repo_exists=0; own_repo=0; foreign_content=0; has_commit=0; repo_head=""; ref_head=""',
		'if [ -e "$REPO_DIR" ]; then',
		'  if [ -d "$REPO_DIR/.git" ] && [ -f "$REPO_DIR/.git/harness-prepare-host.json" ]; then',
		'    repo_exists=1; own_repo=1',
		'    repo_head=$(git -C "$REPO_DIR" rev-parse HEAD 2>/dev/null || true)',
		`    if git -C "$REPO_DIR" cat-file -e ${quoted(commit)}^{commit} 2>/dev/null; then has_commit=1; fi`,
		'  elif [ -d "$REPO_DIR" ] && [ -z "$(ls -A "$REPO_DIR" 2>/dev/null)" ]; then',
		'    repo_exists=0',
		'  else',
		'    foreign_content=1',
		'    echo "E_FOREIGN_REPO_CONTENT: foreign content in repo, not made by --prepare-host" >&2',
		'    ls -la "$REPO_DIR" >&2 || true',
		'    exit 4',
		'  fi',
		'fi',
		'if [ -d "$REF_DIR/.git" ]; then ref_head=$(git -C "$REF_DIR" rev-parse HEAD 2>/dev/null || true); fi',
		'printf "RAN_ON=%s\\nREPO_EXISTS=%s\\nOWN_REPO=%s\\nHAS_COMMIT=%s\\nREPO_HEAD=%s\\nREF_HEAD=%s\\n" "$actual_host" "$repo_exists" "$own_repo" "$has_commit" "$repo_head" "$ref_head"'
	];
	return `/bin/bash -c ${quoted(lines.join('\n'))}`;
}

/** Build the remote script that creates/updates ONLY $HOME/.cache/harness-remote-builds/repo. */
export function buildPrepareApplyScript(options: {
	host: string;
	remoteRepoDir: string;
	referenceRepoDir: string;
	commit: string;
	bundleRelPath?: string;
	skipInstall?: boolean;
}): string {
	const { host, remoteRepoDir, referenceRepoDir, commit, bundleRelPath, skipInstall } = options;
	const lines = [
		'set -eu',
		...buildRemoteHostIdentityGuardLines(host),
		`STAGE_ROOT="$HOME/${REMOTE_BUILD_STAGE_ROOT}"`,
		`REPO_DIR="$HOME/${remoteRepoDir}"`,
		`REF_DIR="$HOME/${referenceRepoDir}"`,
		'MARKER="$REPO_DIR/.git/harness-prepare-host.json"',
		'export PATH="$HOME/.bun/bin:$HOME/.local/bin:/opt/homebrew/bin:$PATH"',
		'mkdir -p "$STAGE_ROOT"',
		'if [ -d "$REPO_DIR/.git" ] && [ -f "$MARKER" ]; then',
		'  true',
		'elif [ ! -e "$REPO_DIR" ] || { [ -d "$REPO_DIR" ] && [ -z "$(ls -A "$REPO_DIR" 2>/dev/null)" ]; }; then',
		'  if [ -d "$REF_DIR/.git" ]; then',
		'    git clone --no-checkout --local "$REF_DIR" "$REPO_DIR"',
		'  else',
		'    git init --quiet "$REPO_DIR"',
		'  fi',
		'else',
		'  echo "E_FOREIGN_REPO_CONTENT: foreign content in repo, not made by --prepare-host" >&2',
		'  ls -la "$REPO_DIR" >&2 || true',
		'  exit 4',
		'fi',
		...(bundleRelPath
			? [
					`BUNDLE="$HOME/${bundleRelPath}"`,
					`git -C "$REPO_DIR" fetch --no-tags "$BUNDLE" "refs/harness/prepare:refs/harness/prepare"`,
					'case "$BUNDLE" in "$HOME/.cache/harness-remote-builds/prep-"*.bundle) [ ! -L "$BUNDLE" ] && rm -f -- "$BUNDLE" ;; esac'
				]
			: []),
		`git -C "$REPO_DIR" checkout --force --detach ${quoted(commit)}`,
		'got_head=$(git -C "$REPO_DIR" rev-parse HEAD)',
		`[ "$got_head" = ${quoted(commit)} ] || { echo "E_COMMIT_MISMATCH: expected=${commit} got=$got_head" >&2; exit 2; }`,
		`[ -f "$REPO_DIR/${REMOTE_BUILD_CLI_ENTRY}" ] || { echo "E_CLI_ENTRY_MISSING: $REPO_DIR/${REMOTE_BUILD_CLI_ENTRY} not found" >&2; exit 5; }`,
		'now_iso=$(date -u +"%Y-%m-%dT%H:%M:%SZ")',
		'printf "{\\"createdBy\\":\\"--prepare-host\\",\\"commit\\":\\"%s\\",\\"updatedAt\\":\\"%s\\"}\\n" "$got_head" "$now_iso" > "$MARKER"',
		...(skipInstall ? [] : ['cd "$REPO_DIR" && bun install --frozen-lockfile']),
		'printf "RAN_ON=%s\\nPREPARED_HEAD=%s\\n" "$actual_host" "$got_head"'
	];
	return `/bin/bash -c ${quoted(lines.join('\n'))}`;
}

function parseKv(stdout: string): Map<string, string> {
	const map = new Map<string, string>();
	for (const line of stdout.split(/\r?\n/)) {
		const idx = line.indexOf('=');
		if (idx > 0) map.set(line.slice(0, idx).trim(), line.slice(idx + 1).trim());
	}
	return map;
}

function createDeltaBundle(cwd: string, commit: string, baseCommits: string[], bundlePath: string): void {
	const validBases = baseCommits.filter((c) => /^[a-f0-9]{40,64}$/.test(c) && hasLocalCommit(cwd, c));
	const tempRef = `refs/harness/prepare`;
	execFileSync('git', ['-C', cwd, 'update-ref', tempRef, commit]);
	try {
		const revArgs = [tempRef, ...validBases.map((b) => `^${b}`)];
		try {
			execFileSync('git', ['-C', cwd, 'bundle', 'create', bundlePath, ...revArgs], { stdio: 'pipe' });
		} catch {
			// Fallback if commit is ancestor of base (empty delta) or disconnected history: full single-ref bundle
			execFileSync('git', ['-C', cwd, 'bundle', 'create', bundlePath, tempRef], { stdio: 'pipe' });
		}
	} finally {
		try {
			execFileSync('git', ['-C', cwd, 'update-ref', '-d', tempRef], { stdio: 'ignore' });
		} catch {
			/* ignore */
		}
	}
}

/**
 * Prepare or update our own clean repository at ~/.cache/harness-remote-builds/repo on a remote host.
 * Existing clones on the remote host (e.g. ~/projects/harness) are ONLY read, never written.
 */
export async function prepareRemoteBuildHost(
	options: PrepareRemoteBuildHostOptions
): Promise<PrepareRemoteBuildHostResult> {
	const env = options.env ?? process.env;
	const host = assertSafeRemoteBuildHost(options.host, env);
	const commit = assertExpectedFullCommit(options.commit);
	const remoteRepoDir = assertSafeRemoteBuildRepoDir(
		options.remoteRepoDir ?? REMOTE_BUILD_DEFAULT_REPO_DIR
	);
	const referenceRepoDir = options.referenceRepoDir ?? 'projects/harness';
	const cwd = options.cwd ?? process.cwd();
	const bundleRelPath = `${REMOTE_BUILD_STAGE_ROOT}/prep-${randomBytes(6).toString('hex')}.bundle`;
	const plannedWrites = [
		`$HOME/${remoteRepoDir} (create or update git checkout to ${commit}, run bun install --frozen-lockfile)`,
		`$HOME/${bundleRelPath} (temporary delta git bundle, deleted after fetch)`,
		`read-only reference: $HOME/${referenceRepoDir} (never written, nothing deleted outside $HOME/${REMOTE_BUILD_STAGE_ROOT}/)`
	];

	if (options.dryRun) {
		return {
			ok: true,
			dryRun: true,
			host,
			commit,
			remoteRepoDir,
			referenceRepoDir,
			bundleTransferred: false,
			updatedExisting: false,
			plannedWrites
		};
	}

	const runId = requireHostWorkLeaseRunId(env);
	const exec = options.exec ?? defaultExec();
	const runLease = async (argv: string[], timeoutMs = 120_000) => {
		const res = await runTrackerHostWorkWithRetry(
			() =>
				exec('tracker', argv.slice(1), {
					cwd,
					env: { META_API_KEY: undefined, TRACKER_RUN_ID: runId },
					timeoutMs
				}),
			{ delaysMs: options.retryDelaysMs, sleep: options.sleep }
		);
		if (res.code !== 0) {
			const code =
				res.code === 97
					? 'E_WRONG_REMOTE_HOST'
					: res.code === 4
						? 'E_FOREIGN_REPO_CONTENT'
						: 'E_PREPARE_HOST_FAILED';
			throw Object.assign(
				new Error(`Prepare host failed on ${host} (exit ${res.code}): ${res.stderr.trim()}`),
				{ code, exitCode: res.code }
			);
		}
		return res;
	};

	const inspectRes = await runLease(
		buildHostWorkSshArgv(host, buildPrepareInspectScript(host, remoteRepoDir, referenceRepoDir, commit))
	);
	const info = parseKv(inspectRes.stdout.toString('utf8'));
	const ranOn = info.get('RAN_ON') ?? '';
	if (ranOn !== host) {
		throw Object.assign(new Error(`E_WRONG_REMOTE_HOST: ran on "${ranOn}" instead of "${host}"`), {
			code: 'E_WRONG_REMOTE_HOST',
			exitCode: 97
		});
	}
	const updatedExisting = info.get('REPO_EXISTS') === '1';
	const hasCommitAlready = info.get('HAS_COMMIT') === '1';
	let bundleTransferred = false;

	const tempDir = mkdtempSync(join(tmpdir(), 'harness-prepare-bundle-'));
	try {
		if (!hasCommitAlready) {
			const localBundle = join(tempDir, 'delta.bundle');
			const bases = [info.get('REPO_HEAD') ?? '', info.get('REF_HEAD') ?? ''].filter(Boolean);
			createDeltaBundle(cwd, commit, bases, localBundle);
			const mkdirRes = await runLease(
				buildHostWorkSshArgv(
					host,
					`/bin/bash -c ${quoted([...buildRemoteHostIdentityGuardLines(host), `mkdir -p "$HOME/${REMOTE_BUILD_STAGE_ROOT}"`].join('\n'))}`
				)
			);
			void mkdirRes;
			await runLease(
				buildSafeRemoteBuildRsyncArgv(host, localBundle, `${host}:${bundleRelPath}`),
				300_000
			);
			bundleTransferred = true;
		}
		await runLease(
			buildHostWorkSshArgv(
				host,
				buildPrepareApplyScript({
					host,
					remoteRepoDir,
					referenceRepoDir,
					commit,
					bundleRelPath: bundleTransferred ? bundleRelPath : undefined,
					skipInstall: options.skipInstall
				})
			),
			600_000
		);
		return {
			ok: true,
			dryRun: false,
			host,
			ranOn,
			commit,
			remoteRepoDir,
			referenceRepoDir,
			bundleTransferred,
			updatedExisting,
			plannedWrites
		};
	} finally {
		if (existsSync(tempDir)) rmSync(tempDir, { recursive: true, force: true });
	}
}
