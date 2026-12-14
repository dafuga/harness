import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import { withHydrogenSlot } from './factoryRunMuseLimiter';
import {
	buildStagedInputEnvExports,
	stageNonGitBuildInputs,
	type StagedRemoteBuildInputs
} from './factoryRunNonGitInputs';
import { checkFreshGeminiQuota } from './factoryRunQuota';
import { resumeOutputDir } from './factoryRunResume';
import {
	assertRemoteBuildHydrogenModel,
	assertSafeRemoteBuildHost,
	assertSafeRemoteBuildRepoDir,
	assertSafeRemoteBuildRunFolder,
	buildHostWorkSshArgv,
	buildRemoteBuildProbeScript,
	buildRemoteGitLockHelpers,
	buildRemoteHostIdentityGuardLines,
	buildRemoteItemLockLines,
	buildSafeRemoteBuildCleanupCmd,
	buildSafeRemoteBuildRsyncArgv,
	parseRemoteBuildProbeOutput,
	REMOTE_BUILD_CLI_ENTRY,
	REMOTE_BUILD_DEFAULT_REPO_DIR,
	REMOTE_BUILD_LOAD_LIMIT,
	REMOTE_BUILD_STAGE_ROOT,
	requireHostWorkLeaseRunId,
	resolveExpectedRemoteCommit,
	resolveRemoteBuildConcurrency
} from './factoryRunRemoteBuildHostSafety';
import type {
	RemoteBuildHostExec,
	RemoteBuildHostProbeOptions,
	RemoteBuildHostProbeResult,
	RemoteBuildHostReceipt,
	RemoteBuildHostRunOptions,
	RemoteBuildHostSmokeResult
} from './factoryRunRemoteBuildHost.types';
import {
	ensureRemotePlanCommit,
	extractRemotePlanPin,
	MAX_REMOTE_BUNDLE_BYTES
} from './factoryRunRemotePlanSync';
import { acquireTestHostSlot } from './factoryRunTestHostPool';
import { runTrackerHostWorkWithRetry } from './factoryRunTrackerRetry';
import { uiPartTransportQuoted } from './factoryRunUiPartTransport';

const quoted = uiPartTransportQuoted;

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

async function runUnderLease(
	argv: string[],
	ctx: {
		cwd: string;
		runId: string;
		exec: RemoteBuildHostExec;
		retryDelaysMs?: readonly number[];
		sleep?: (ms: number) => Promise<void>;
		timeoutMs?: number;
		signal?: AbortSignal;
	}
) {
	if (argv[0] !== 'tracker' || argv[1] !== 'host-work' || argv[2] !== 'ssh') {
		throw Object.assign(new Error('Refused: remote build command must run via tracker host-work ssh'), {
			code: 'E_HOST_WORK_LEASE_REQUIRED'
		});
	}
	if (argv.includes('--delete') || argv.includes('--relative')) {
		throw Object.assign(new Error('Refused: rsync --delete/--relative is forbidden'), {
			code: 'E_UNSAFE_RSYNC_FLAG'
		});
	}
	const res = await runTrackerHostWorkWithRetry(
		() =>
			ctx.exec('tracker', argv.slice(1), {
				cwd: ctx.cwd,
				env: { META_API_KEY: undefined, TRACKER_RUN_ID: ctx.runId },
				timeoutMs: ctx.timeoutMs ?? 60_000,
				signal: ctx.signal
			}),
		{ delaysMs: ctx.retryDelaysMs, sleep: ctx.sleep }
	);
	return res;
}

/** One read-only check under one tracker host-work lease (no account data printed). */
export async function probeRemoteBuildHost(
	host: string,
	options: RemoteBuildHostProbeOptions = {}
): Promise<RemoteBuildHostProbeResult> {
	const env = options.env ?? process.env;
	const safeHost = assertSafeRemoteBuildHost(host, env);
	const runId = requireHostWorkLeaseRunId(env);
	const exec = options.exec ?? defaultExec();
	const argv = buildHostWorkSshArgv(
		safeHost,
		buildRemoteBuildProbeScript(safeHost, options.remoteRepoDir)
	);
	const res = await runUnderLease(argv, {
		cwd: options.cwd ?? process.cwd(),
		runId,
		exec,
		retryDelaysMs: options.retryDelaysMs,
		sleep: options.sleep,
		timeoutMs: 30_000
	});
	if (res.code !== 0) {
		throw Object.assign(
			new Error(`Probe failed on ${safeHost} (exit ${res.code}): ${res.stderr.trim()}`),
			{ code: 'E_BUILD_HOST_PROBE_FAILED', exitCode: res.code }
		);
	}
	return parseRemoteBuildProbeOutput(safeHost, res.stdout.toString('utf8'));
}

/**
 * Export `refs/heads/build/<item>` as a delta bundle above `expectedCommit` only.
 * Never falls back to full history; on failure or size > maxBytes writes build-branch.export-error.txt.
 */
export function buildRemoteBranchExportLines(
	remoteRunDir: string,
	item: string,
	expectedCommit: string,
	maxBytes = MAX_REMOTE_BUNDLE_BYTES
): string[] {
	const ref = `refs/heads/build/${item}`;
	const outBundle = `"$HOME/${remoteRunDir}/out/build-branch.bundle"`;
	const tmpBundle = `"$HOME/${remoteRunDir}/out/build-branch.bundle.tmp"`;
	const errFile = `"$HOME/${remoteRunDir}/out/build-branch.export-error.txt"`;
	return [
		`if git -C "$WORK_REPO" show-ref --verify --quiet ${quoted(ref)}; then`,
		`  rm -f ${tmpBundle} ${outBundle} ${errFile}`,
		`  if ! err_msg=$(git -C "$WORK_REPO" bundle create ${tmpBundle} ${quoted(ref)} ${quoted('^' + expectedCommit)} 2>&1); then`,
		`    rm -f ${tmpBundle}`,
		`    printf "E_BUILD_BRANCH_EXPORT: delta bundle failed for %s above %s (%s)\\n" ${quoted(ref)} ${quoted(expectedCommit)} "$err_msg" > ${errFile}`,
		'  else',
		`    bundle_bytes=$(wc -c < ${tmpBundle} | tr -d '[:space:]')`,
		`    if [ "$bundle_bytes" -gt ${maxBytes} ]; then`,
		`      rm -f ${tmpBundle}`,
		`      printf "E_BUILD_BRANCH_EXPORT: bundle size %s exceeds limit %s for %s\\n" "$bundle_bytes" ${maxBytes} ${quoted(ref)} > ${errFile}`,
		'    else',
		`      mv ${tmpBundle} ${outBundle}`,
		'    fi',
		'  fi',
		'fi'
	];
}

function buildRemoteRunFactoryCmd(
	options: RemoteBuildHostRunOptions & { smoke?: boolean },
	remoteRepoDir: string,
	remoteRunDir: string,
	expectedCommit: string,
	staged: StagedRemoteBuildInputs
): string {
	const remoteOut = staged.hasPriorResume
		? `"$HOME/${remoteRunDir}/prior-work"`
		: `"$HOME/${remoteRunDir}/out"`;
	const trackerItemId =
		options.trackerItem?.trim() ||
		(typeof options.inputs?.trackerItem === 'string' ? options.inputs.trackerItem.trim() : '');
	const args = [
		'bun',
		quoted(REMOTE_BUILD_CLI_ENTRY),
		'build',
		'run-factory',
		quoted(options.factoryName),
		'--out',
		remoteOut,
		'--model',
		quoted(options.model),
		'--json'
	];
	if (options.smoke) args.push('--smoke');
	if (options.prepareUiBuildBranch) args.push('--prepare-ui-branch');
	if (options.modelReason) args.push('--model-reason', quoted(options.modelReason));
	if (options.flow) args.push('--flow', quoted(options.flow));
	if (options.planPath) args.push('--plan', quoted(options.planPath));
	if (options.stepsDir) args.push('--steps', quoted(options.stepsDir));
	if (trackerItemId) args.push('--tracker-item', quoted(trackerItemId));
	if (options.resume) args.push('--resume');
	if (options.resumeFrom) args.push('--from', quoted(options.resumeFrom));
	if (options.budgetUsd !== undefined) args.push('--budget-usd', String(options.budgetUsd));
	if (staged.hasInputs) args.push('--inputs', `"$HOME/${remoteRunDir}/in/inputs.json"`);
	if (staged.findingsBase)
		args.push('--findings-file', `"$HOME/${remoteRunDir}/in/${staged.findingsBase}"`);
	if (staged.hasBaseDir) {
		args.push('--base', `"$HOME/${remoteRunDir}/in/${staged.stagedBaseRel ?? 'base'}"`);
	}
	const localRootAbs = resolve(options.cwd ?? process.cwd());
	const localOutAbs = resolve(options.outDir);
	const translatePriorLines = staged.hasPriorResume
		? [
				`mkdir -p "$HOME/${remoteRunDir}/prior-work"`,
				`cp -R "$HOME/${remoteRunDir}/in/prior/." "$HOME/${remoteRunDir}/prior-work/"`,
				`bun -e 'import { existsSync, readFileSync, writeFileSync } from "node:fs"; const [dir, localOut, localRoot, remOut, remRoot] = process.argv.slice(1); for (const f of ["resume-state.json", "run-receipt.json"]) { const p = dir + "/" + f; if (!existsSync(p)) continue; const raw = readFileSync(p, "utf8"); const next = raw.split(localOut).join(remOut).split(localRoot).join(remRoot); if (next !== raw) writeFileSync(p, next, "utf8"); }' "$HOME/${remoteRunDir}/prior-work" ${quoted(localOutAbs)} ${quoted(localRootAbs)} "$HOME/${remoteRunDir}/prior-work" "$WORK_REPO"`
			]
		: [];
	const lines = [
		'set -u',
		...buildRemoteHostIdentityGuardLines(options.host),
		...buildRemoteGitLockHelpers(),
		`WORK_REPO="$HOME/${remoteRepoDir}"`,
		'CHILD_PID=""',
		'ITEM_LOCK_HELD=0',
		'ITEM_LOCK_DIR=""',
		'terminate_child() {',
		'  if [ -n "$CHILD_PID" ]; then',
		'    kill -TERM -- "-$CHILD_PID" 2>/dev/null || true',
		'    kill -TERM "$CHILD_PID" 2>/dev/null || true',
		'    sleep 0.2',
		'    kill -KILL -- "-$CHILD_PID" 2>/dev/null || true',
		'    kill -KILL "$CHILD_PID" 2>/dev/null || true',
		'    wait "$CHILD_PID" 2>/dev/null || true',
		'    CHILD_PID=""',
		'  fi',
		'  release_git_lock',
		'  if [ "$ITEM_LOCK_HELD" = "1" ] && [ -n "$ITEM_LOCK_DIR" ]; then',
		'    rm -rf "$ITEM_LOCK_DIR" 2>/dev/null || true',
		'    ITEM_LOCK_HELD=0',
		'  fi',
		'}',
		'trap "terminate_child; exit 129" HUP',
		'trap "terminate_child; exit 130" INT',
		'trap "terminate_child; exit 143" TERM',
		'trap terminate_child EXIT',
		...(trackerItemId && !options.smoke
			? buildRemoteItemLockLines(trackerItemId, remoteRunDir.split('/').pop() ?? 'run')
			: []),
		'remote_head=$(git -C "$WORK_REPO" rev-parse HEAD 2>/dev/null || true)',
		`[ "$remote_head" = ${quoted(expectedCommit)} ] || { echo "E_COMMIT_MISMATCH: expected=${expectedCommit} remote=$remote_head" >&2; exit 2; }`,
		'[ -z "$(git -C "$WORK_REPO" --no-optional-locks status --porcelain 2>/dev/null)" ] || { echo "E_REMOTE_REPO_DIRTY: $WORK_REPO has uncommitted changes" >&2; exit 3; }',
		`[ -f "$WORK_REPO/${REMOTE_BUILD_CLI_ENTRY}" ] || { echo "E_CLI_ENTRY_MISSING: $WORK_REPO/${REMOTE_BUILD_CLI_ENTRY} not found" >&2; exit 5; }`,
		`printf "%s\\n" "$actual_host" > "$HOME/${remoteRunDir}/out/.ran-on"`,
		'export PATH="$HOME/.bun/bin:$HOME/.local/bin:/opt/homebrew/bin:$PATH"',
		'export HARNESS_REMOTE_BUILD_NO_PUSH=1',
		...buildStagedInputEnvExports(remoteRunDir, staged),
		'cd "$WORK_REPO"',
		...translatePriorLines,
		'rc=0',
		'set -m',
		`${args.join(' ')} &`,
		'CHILD_PID=$!',
		'wait "$CHILD_PID" || rc=$?',
		'CHILD_PID=""',
		...(staged.hasPriorResume
			? [
					`for d in "$HOME/${remoteRunDir}/prior-work"/resume-*; do [ -d "$d" ] && cp -R "$d/." "$HOME/${remoteRunDir}/out/"; done`
				]
			: []),
		...(options.prepareUiBuildBranch && !options.smoke && trackerItemId
			? [
					'acquire_git_lock',
					...buildRemoteBranchExportLines(remoteRunDir, trackerItemId, expectedCommit),
					'release_git_lock'
				]
			: []),
		'exit $rc'
	];
	return `/bin/bash -c ${quoted(lines.join('\n'))}`;
}

function last40Lines(stdout: Buffer, stderr: string): string[] {
	const combined = `${stdout.toString('utf8')}\n${stderr}`.replace(/\r\n/g, '\n').trimEnd();
	if (!combined) return [];
	return combined.split('\n').slice(-40);
}

/**
 * Import `refs/heads/build/<item>` from a fetched remote `build-branch.bundle` into the local repo.
 * Creates if absent, fast-forwards if ancestor, and refuses with E_BUILD_BRANCH_DIVERGED if diverged.
 */
export function importRemoteBuildBranch(
	localRepoDir: string,
	bundlePath: string,
	item: string
): { branch: string; commit: string; action: 'created' | 'fast-forwarded' | 'unchanged' } {
	if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(item)) {
		throw Object.assign(new Error(`E_INVALID_BUILD_ITEM: invalid build item "${item}"`), {
			code: 'E_INVALID_BUILD_ITEM'
		});
	}
	const branch = `build/${item}`;
	const ref = `refs/heads/${branch}`;
	const heads = execFileSync('git', ['bundle', 'list-heads', bundlePath], {
		cwd: localRepoDir,
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'pipe']
	});
	if (!heads.split('\n').some((line) => line.trim().endsWith(` ${ref}`) || line.trim().endsWith(`\t${ref}`))) {
		throw Object.assign(new Error(`E_BUILD_BRANCH_MISSING: ${bundlePath} does not contain ${ref}`), {
			code: 'E_BUILD_BRANCH_MISSING'
		});
	}
	execFileSync('git', ['-C', localRepoDir, 'fetch', '--no-tags', bundlePath, ref], {
		stdio: ['ignore', 'pipe', 'pipe']
	});
	const fetchedSha = execFileSync('git', ['-C', localRepoDir, 'rev-parse', '--verify', 'FETCH_HEAD^{commit}'], {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'pipe']
	}).trim();
	let localSha = '';
	try {
		localSha = execFileSync('git', ['-C', localRepoDir, 'show-ref', '--verify', '--hash', ref], {
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'pipe']
		}).trim();
	} catch {
		localSha = '';
	}
	if (!localSha) {
		execFileSync('git', ['-C', localRepoDir, 'update-ref', ref, fetchedSha], {
			stdio: ['ignore', 'pipe', 'pipe']
		});
		return { branch, commit: fetchedSha, action: 'created' };
	}
	if (localSha === fetchedSha) return { branch, commit: fetchedSha, action: 'unchanged' };
	try {
		execFileSync('git', ['-C', localRepoDir, 'merge-base', '--is-ancestor', localSha, fetchedSha], {
			stdio: ['ignore', 'pipe', 'pipe']
		});
	} catch {
		throw Object.assign(
			new Error(
				`E_BUILD_BRANCH_DIVERGED: local ${ref} (${localSha.slice(0, 12)}) is not an ancestor of fetched ${fetchedSha.slice(0, 12)}; refusing to overwrite`
			),
			{ code: 'E_BUILD_BRANCH_DIVERGED' }
		);
	}
	execFileSync('git', ['-C', localRepoDir, 'update-ref', ref, fetchedSha, localSha], {
		stdio: ['ignore', 'pipe', 'pipe']
	});
	return { branch, commit: fetchedSha, action: 'fast-forwarded' };
}

function findFreshReceipt(targetOutDir: string): string | undefined {
	const direct = join(targetOutDir, 'run-receipt.json');
	if (existsSync(direct)) return direct;
	if (!existsSync(targetOutDir)) return undefined;
	const resumes = readdirSync(targetOutDir)
		.filter((name) => name.startsWith('resume-'))
		.sort()
		.reverse();
	for (const name of resumes) {
		const nested = join(targetOutDir, name, 'run-receipt.json');
		if (existsSync(nested)) return nested;
	}
	return undefined;
}

/**
 * Run one Hydrogen build on a remote build host (e.g. harbor-mbp-2):
 * 1) Requires tracker host-work lease (no direct ssh)
 * 2) Checks 87% weekly / 5h Gemini quota locally BEFORE starting
 * 3) Holds withHydrogenSlot() on this Mac so it counts in the shared total
 * 4) Enforces 1 build at a time on the host and load < 15
 * 5) Copies only into one new per-run folder, copies results into outDir, records host & model
 */
export async function runFactoryOnBuildHost(
	options: RemoteBuildHostRunOptions
): Promise<RemoteBuildHostReceipt> {
	const env = options.env ?? process.env;
	const host = assertSafeRemoteBuildHost(options.host, env);
	const model = assertRemoteBuildHydrogenModel(options.model);
	const runId = requireHostWorkLeaseRunId(env);
	const quota = await (options.quotaCheck ?? (() => checkFreshGeminiQuota({ env })))();
	if (!quota.allowed) {
		throw Object.assign(new Error(`E_GEMINI_QUOTA_STOP: ${quota.reason}`), {
			code: 'E_GEMINI_QUOTA_STOP',
			reason: quota.reason
		});
	}
	const cwd = options.cwd ?? process.cwd();
	const exec = options.exec ?? defaultExec();
	const remoteRepoDir = assertSafeRemoteBuildRepoDir(
		options.remoteRepoDir ?? REMOTE_BUILD_DEFAULT_REPO_DIR
	);
	const expectedCommit = resolveExpectedRemoteCommit(cwd, options.expectedCommit);
	const abortController = new AbortController();
	const onSignal = () => abortController.abort(new Error('Remote build interrupted by signal'));
	const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;
	if (options.signal) {
		if (options.signal.aborted) abortController.abort(options.signal.reason);
		else options.signal.addEventListener('abort', onSignal, { once: true });
	}
	for (const sig of signals) process.on(sig, onSignal);
	try {
		return await withHydrogenSlot(
			options.limiterOverrides,
			async () => {
				const places = resolveRemoteBuildConcurrency(options.maxConcurrentBuilds, env);
				const buildSlot = await acquireTestHostSlot({
					hosts: [{ host, places, capabilities: ['render', 'headless'], released: true }],
					stateDir: options.poolStateDir,
					env,
					pollMs: 25,
					maxWaitMs: 600_000
				});
				const remoteRunId = `build-${randomBytes(6).toString('hex')}-${randomBytes(6).toString('hex')}`;
				const remoteRunFolder = assertSafeRemoteBuildRunFolder(
					`${REMOTE_BUILD_STAGE_ROOT}/${remoteRunId}`
				);
				const nowDate = options.now?.() ?? new Date();
				const startedAt = nowDate.toISOString();
				const targetOutDir = resumeOutputDir(options.outDir, nowDate);
				mkdirSync(targetOutDir, { recursive: true });
				let staged: StagedRemoteBuildInputs | undefined;
				let createdRemote = false;
				let preserveRemoteOnError = false;
				try {
					staged = stageNonGitBuildInputs({
						factoryName: options.factoryName,
						cwd,
						outDir: options.outDir,
						inputs: options.inputs,
						findingsFile: options.findingsFile,
						baseDir: options.baseDir,
						resume: options.resume,
						env
					});
					const probe = await probeRemoteBuildHost(host, {
						remoteRepoDir,
						cwd,
						env,
						exec,
						retryDelaysMs: options.retryDelaysMs,
						sleep: options.sleep
					});
					if (!probe.loadBelow15) {
						throw Object.assign(
							new Error(
								`E_BUILD_HOST_OVERLOADED: ${host} load1=${probe.load1} >= ${REMOTE_BUILD_LOAD_LIMIT}`
							),
							{ code: 'E_BUILD_HOST_OVERLOADED', load1: probe.load1 }
						);
					}
					if (probe.repoHead !== expectedCommit) {
						throw Object.assign(
							new Error(
								`E_COMMIT_MISMATCH: ${host} repoHead=${probe.repoHead} != expected=${expectedCommit}`
							),
							{ code: 'E_COMMIT_MISMATCH', expectedCommit, remoteCommit: probe.repoHead }
						);
					}
					if (!probe.repoClean) {
						throw Object.assign(
							new Error(`E_REMOTE_REPO_DIRTY: ${host} ${remoteRepoDir} has uncommitted changes`),
							{ code: 'E_REMOTE_REPO_DIRTY' }
						);
					}
					const pin = extractRemotePlanPin(options.inputs);
					if (pin) {
						await ensureRemotePlanCommit({
							host,
							runId,
							remoteRepoDir,
							remoteBaseCommits: [expectedCommit],
							pin,
							cwd,
							pinSourceRepos: options.pinSourceRepos,
							exec,
							retryDelaysMs: options.retryDelaysMs,
							sleep: options.sleep,
							signal: abortController.signal
						});
					}
					const mkdirCmd = `/bin/bash -c ${quoted(
						[
							...buildRemoteHostIdentityGuardLines(host),
							`mkdir -p "$HOME/${REMOTE_BUILD_STAGE_ROOT}" && mkdir "$HOME/${remoteRunFolder}" && mkdir "$HOME/${remoteRunFolder}/in" "$HOME/${remoteRunFolder}/out"`
						].join('\n')
					)}`;
					const mkRes = await runUnderLease(buildHostWorkSshArgv(host, mkdirCmd), {
						cwd,
						runId,
						exec,
						retryDelaysMs: options.retryDelaysMs,
						sleep: options.sleep,
						signal: abortController.signal
					});
					if (mkRes.code !== 0) {
						throw new Error(`Failed to create remote build folder on ${host}: ${mkRes.stderr.trim()}`);
					}
					createdRemote = true;
					const pushRes = await runUnderLease(
						buildSafeRemoteBuildRsyncArgv(
							host,
							staged.localStage + sep,
							`${host}:${remoteRunFolder}/in/`
						),
						{
							cwd,
							runId,
							exec,
							retryDelaysMs: options.retryDelaysMs,
							sleep: options.sleep,
							signal: abortController.signal
						}
					);
					if (pushRes.code !== 0) {
						throw new Error(`Failed to copy build inputs to ${host}: ${pushRes.stderr.trim()}`);
					}
					const runCmd = buildRemoteRunFactoryCmd(
						{ ...options, model },
						remoteRepoDir,
						remoteRunFolder,
						expectedCommit,
						staged
					);
					const runRes = await runUnderLease(buildHostWorkSshArgv(host, runCmd), {
						cwd,
						runId,
						exec,
						retryDelaysMs: options.retryDelaysMs,
						sleep: options.sleep,
						timeoutMs: 1_800_000,
						signal: abortController.signal
					});
					writeFileSync(
						join(targetOutDir, 'remote-run.log'),
						`exitCode=${runRes.code}\n--- STDOUT ---\n${runRes.stdout.toString('utf8')}\n--- STDERR ---\n${runRes.stderr}\n`,
						'utf8'
					);
					const pullRes = await runUnderLease(
						buildSafeRemoteBuildRsyncArgv(
							host,
							`${host}:${remoteRunFolder}/out/`,
							targetOutDir + sep
						),
						{ cwd, runId, exec, retryDelaysMs: options.retryDelaysMs, sleep: options.sleep }
					);
					if (pullRes.code !== 0) {
						throw new Error(`Failed to copy build results from ${host}: ${pullRes.stderr.trim()}`);
					}
					const receiptPath = findFreshReceipt(targetOutDir);
					if (!receiptPath) {
						const failurePath = join(targetOutDir, 'remote-run-without-receipt.json');
						writeFileSync(
							failurePath,
							JSON.stringify(
								{
									error: 'remote run without receipt',
									code: 'E_REMOTE_RUN_WITHOUT_RECEIPT',
									host,
									model,
									expectedCommit,
									remoteRunId,
									startedAt,
									endedAt: new Date().toISOString(),
									exitCode: runRes.code,
									logFile: join(targetOutDir, 'remote-run.log'),
									outputTail: last40Lines(runRes.stdout, runRes.stderr)
								},
								null,
								2
							) + '\n',
							'utf8'
						);
						throw Object.assign(
							new Error(
								`E_REMOTE_RUN_WITHOUT_RECEIPT: remote run without receipt on ${host} (exit ${runRes.code}); details in ${failurePath}`
							),
							{ code: 'E_REMOTE_RUN_WITHOUT_RECEIPT', exitCode: runRes.code, failurePath }
						);
					}
					const ranOnFile = join(targetOutDir, '.ran-on');
					const ranOn = existsSync(ranOnFile)
						? readFileSync(ranOnFile, 'utf8').trim()
						: probe.ranOn;
					if (ranOn !== host) {
						throw Object.assign(
							new Error(
								`E_WRONG_REMOTE_HOST: remote run executed on "${ranOn || 'unknown'}" instead of "${host}"`
							),
							{ code: 'E_WRONG_REMOTE_HOST', exitCode: 97 }
						);
					}
					const branchExportErrPath = join(targetOutDir, 'build-branch.export-error.txt');
					if (existsSync(branchExportErrPath)) {
						preserveRemoteOnError = true;
						const reason = readFileSync(branchExportErrPath, 'utf8').trim();
						throw Object.assign(
							new Error(`${reason} (remote result preserved at ${host}:~/${remoteRunFolder})`),
							{ code: 'E_BUILD_BRANCH_EXPORT' }
						);
					}
					const branchBundlePath = join(targetOutDir, 'build-branch.bundle');
					const itemForBranch =
						options.trackerItem?.trim() ||
						(typeof options.inputs?.item === 'string' ? options.inputs.item.trim() : '');
					if (options.prepareUiBuildBranch && itemForBranch && existsSync(branchBundlePath)) {
						importRemoteBuildBranch(cwd, branchBundlePath, itemForBranch);
					}
					const raw = JSON.parse(readFileSync(receiptPath, 'utf8')) as RemoteBuildHostReceipt;
					const stamped: RemoteBuildHostReceipt = {
						...raw,
						buildHost: host,
						ranOn,
						model: raw.model ?? model,
						receiptPath
					};
					writeFileSync(receiptPath, JSON.stringify(stamped, null, 2) + '\n', 'utf8');
					return stamped;
				} catch (error) {
					const logPath = join(targetOutDir, 'remote-run.log');
					if (!existsSync(logPath)) {
						const errCode =
							error && typeof error === 'object' && typeof (error as { code?: unknown }).code === 'string'
								? (error as { code: string }).code
								: 'E_REMOTE_BUILD_REFUSED';
						const msg = error instanceof Error ? error.message : String(error);
						writeFileSync(
							logPath,
							[
								'refused=true',
								`code=${errCode}`,
								`host=${host}`,
								`expectedCommit=${expectedCommit}`,
								`remoteRunId=${remoteRunId}`,
								`startedAt=${startedAt}`,
								`endedAt=${new Date().toISOString()}`,
								`reason=${msg}`
							].join('\n') + '\n',
							'utf8'
						);
					}
					throw error;
				} finally {
					if (createdRemote && !preserveRemoteOnError) {
						const cleanupArgv = buildHostWorkSshArgv(
							host,
							`/bin/bash -c ${quoted(
								[...buildRemoteHostIdentityGuardLines(host), buildSafeRemoteBuildCleanupCmd(remoteRunFolder)].join('\n')
							)}`
						);
						await runUnderLease(cleanupArgv, {
							cwd,
							runId,
							exec,
							retryDelaysMs: [],
							sleep: options.sleep
						}).catch(() => undefined);
					}
					if (staged) rmSync(staged.localStage, { recursive: true, force: true });
					await buildSlot.release();
				}
			},
			env
		);
	} finally {
		for (const sig of signals) process.off(sig, onSignal);
		options.signal?.removeEventListener('abort', onSignal);
	}
}

/**
 * Run the REAL factory flow on the remote host with --smoke (stops right before the first
 * AI model call, or right before test-part if no model is needed; 0 model calls).
 * Exercises the exact same non-git staging, env vars, planCommit sync, --resume, and --base.
 */
export async function smokeRemoteBuildHost(
	options: Omit<RemoteBuildHostRunOptions, 'model'> & { model?: string }
): Promise<RemoteBuildHostSmokeResult> {
	const env = options.env ?? process.env;
	const host = assertSafeRemoteBuildHost(options.host, env);
	const runId = requireHostWorkLeaseRunId(env);
	const cwd = options.cwd ?? process.cwd();
	const exec = options.exec ?? defaultExec();
	const model = options.model ?? 'gemini-4-hydrogen:medium';
	const remoteRepoDir = assertSafeRemoteBuildRepoDir(
		options.remoteRepoDir ?? REMOTE_BUILD_DEFAULT_REPO_DIR
	);
	const expectedCommit = resolveExpectedRemoteCommit(cwd, options.expectedCommit);
	const staged = stageNonGitBuildInputs({
		factoryName: options.factoryName,
		cwd,
		outDir: options.outDir,
		inputs: options.inputs,
		findingsFile: options.findingsFile,
		baseDir: options.baseDir,
		resume: options.resume,
		env
	});
	const remoteRunId = `build-${randomBytes(6).toString('hex')}-${randomBytes(6).toString('hex')}`;
	const remoteRunFolder = assertSafeRemoteBuildRunFolder(`${REMOTE_BUILD_STAGE_ROOT}/${remoteRunId}`);
	let createdRemote = false;
	try {
		const probe = await probeRemoteBuildHost(host, {
			remoteRepoDir,
			cwd,
			env,
			exec,
			retryDelaysMs: options.retryDelaysMs,
			sleep: options.sleep
		});
		if (probe.repoHead !== expectedCommit) {
			throw Object.assign(
				new Error(`E_COMMIT_MISMATCH: ${host} repoHead=${probe.repoHead} != expected=${expectedCommit}`),
				{ code: 'E_COMMIT_MISMATCH' }
			);
		}
		if (!probe.repoClean) {
			throw Object.assign(
				new Error(`E_REMOTE_REPO_DIRTY: ${host} ${remoteRepoDir} has uncommitted changes`),
				{ code: 'E_REMOTE_REPO_DIRTY' }
			);
		}
		const pin = extractRemotePlanPin(options.inputs);
		let planTransferred = false;
		if (pin) {
			const synced = await ensureRemotePlanCommit({
				host,
				runId,
				remoteRepoDir,
				remoteBaseCommits: [expectedCommit],
				pin,
				cwd,
				pinSourceRepos: options.pinSourceRepos,
				exec,
				retryDelaysMs: options.retryDelaysMs,
				sleep: options.sleep
			});
			planTransferred = synced.transferred;
		}
		const mkdirCmd = `/bin/bash -c ${quoted(
			[
				...buildRemoteHostIdentityGuardLines(host),
				`mkdir -p "$HOME/${REMOTE_BUILD_STAGE_ROOT}" && mkdir "$HOME/${remoteRunFolder}" && mkdir "$HOME/${remoteRunFolder}/in" "$HOME/${remoteRunFolder}/out"`
			].join('\n')
		)}`;
		const mkRes = await runUnderLease(buildHostWorkSshArgv(host, mkdirCmd), { cwd, runId, exec });
		if (mkRes.code !== 0) throw new Error(`Smoke mkdir failed on ${host}: ${mkRes.stderr.trim()}`);
		createdRemote = true;
		const pushRes = await runUnderLease(
			buildSafeRemoteBuildRsyncArgv(host, staged.localStage + sep, `${host}:${remoteRunFolder}/in/`),
			{ cwd, runId, exec }
		);
		if (pushRes.code !== 0) throw new Error(`Smoke stage copy failed on ${host}: ${pushRes.stderr.trim()}`);

		const smokeCmd = buildRemoteRunFactoryCmd(
			{ ...options, model, smoke: true },
			remoteRepoDir,
			remoteRunFolder,
			expectedCommit,
			staged
		);
		const smokeRes = await runUnderLease(buildHostWorkSshArgv(host, smokeCmd), {
			cwd,
			runId,
			exec,
			timeoutMs: 180_000
		});
		if (smokeRes.code === 97) {
			throw Object.assign(new Error(`E_WRONG_REMOTE_HOST: ${smokeRes.stderr.trim()}`), {
				code: 'E_WRONG_REMOTE_HOST',
				exitCode: 97
			});
		}
		let parsed:
			| {
					status?: string;
					steps?: Array<{ stepId: string; status: string; error?: string }>;
					smokeStop?: { nextStep: string; message: string; passedSteps: string[] };
			  }
			| undefined;
		try {
			parsed = JSON.parse(smokeRes.stdout.toString('utf8').trim());
		} catch {
			/* non-JSON failure */
		}
		const passedSteps =
			parsed?.smokeStop?.passedSteps ??
			(parsed?.steps ?? []).filter((s) => s.status === 'passed').map((s) => s.stepId);
		const failedStep = (parsed?.steps ?? []).find((s) => s.status === 'failed');
		const ok = smokeRes.code === 0 && parsed?.status === 'smoke' && Boolean(parsed?.smokeStop);
		return {
			ok,
			status: ok ? 'smoke' : 'failed',
			host,
			ranOn: probe.ranOn,
			commit: expectedCommit,
			cliEntry: REMOTE_BUILD_CLI_ENTRY,
			passedSteps,
			...(parsed?.smokeStop?.nextStep ? { nextStep: parsed.smokeStop.nextStep } : {}),
			smokeMessage:
				parsed?.smokeStop?.message ??
				failedStep?.error ??
				(smokeRes.stderr.trim() || `smoke exited ${smokeRes.code}`),
			...(pin ? { planCommit: pin.planCommit, planTransferred } : {}),
			stagedFiles: staged.manifestFiles.length,
			load1: probe.load1,
			modelCalls: 0,
			exitCode: smokeRes.code,
			...(!ok ? { error: failedStep?.error ?? smokeRes.stderr.trim() } : {})
		};
	} finally {
		if (createdRemote) {
			const cleanupArgv = buildHostWorkSshArgv(
				host,
				`/bin/bash -c ${quoted([...buildRemoteHostIdentityGuardLines(host), buildSafeRemoteBuildCleanupCmd(remoteRunFolder)].join('\n'))}`
			);
			await runUnderLease(cleanupArgv, { cwd, runId, exec, retryDelaysMs: [] }).catch(() => undefined);
		}
		rmSync(staged.localStage, { recursive: true, force: true });
	}
}
