import { createHash, randomBytes } from 'node:crypto';
import {
	copyFileSync,
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import { withHydrogenSlot } from './factoryRunMuseLimiter';
import { checkFreshGeminiQuota } from './factoryRunQuota';
import { resumeOutputDir } from './factoryRunResume';
import {
	assertNoSecretFilesInDir,
	assertRemoteBuildHydrogenModel,
	assertSafeRemoteBuildHost,
	assertSafeRemoteBuildRepoDir,
	assertSafeRemoteBuildRunFolder,
	buildHostWorkSshArgv,
	buildRemoteBuildProbeScript,
	buildRemoteHostIdentityGuardLines,
	buildSafeRemoteBuildCleanupCmd,
	buildSafeRemoteBuildRsyncArgv,
	parseRemoteBuildProbeOutput,
	REMOTE_BUILD_CLI_ENTRY,
	REMOTE_BUILD_DEFAULT_REPO_DIR,
	REMOTE_BUILD_LOAD_LIMIT,
	REMOTE_BUILD_STAGE_ROOT,
	requireHostWorkLeaseRunId,
	resolveExpectedRemoteCommit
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
	extractRemotePlanPin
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

function resolveLocalBaseDir(options: RemoteBuildHostRunOptions): string | undefined {
	if (!options.baseDir) return undefined;
	if (isAbsolute(options.baseDir) && existsSync(options.baseDir)) return options.baseDir;
	const underOut = resolve(options.outDir, options.baseDir);
	if (existsSync(underOut)) return underOut;
	const underCwd = resolve(options.cwd ?? process.cwd(), options.baseDir);
	if (existsSync(underCwd)) return underCwd;
	throw Object.assign(new Error(`E_REQUIRED_INPUT_MISSING: --base folder not found: ${options.baseDir}`), {
		code: 'E_REQUIRED_INPUT_MISSING'
	});
}

function hashStagedTree(rootDir: string): Array<{ path: string; sha256: string; bytes: number }> {
	const entries: Array<{ path: string; sha256: string; bytes: number }> = [];
	const walk = (dir: string) => {
		for (const item of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
			const abs = join(dir, item.name);
			if (item.isDirectory()) {
				walk(abs);
			} else if (item.isFile() && item.name !== 'stage-manifest.json') {
				const buf = readFileSync(abs);
				entries.push({
					path: relative(rootDir, abs).split(sep).join('/'),
					sha256: createHash('sha256').update(buf).digest('hex'),
					bytes: buf.byteLength
				});
			}
		}
	};
	walk(rootDir);
	return entries;
}

function stageRemoteBuildInputs(options: RemoteBuildHostRunOptions): {
	localStage: string;
	hasInputs: boolean;
	findingsBase?: string;
	hasBaseDir: boolean;
	hasPriorResume: boolean;
	manifestFiles: Array<{ path: string; sha256: string; bytes: number }>;
} {
	const localStage = mkdtempSync(join(tmpdir(), 'harness-remote-build-stage-'));
	let hasInputs = false;
	if (options.inputs && Object.keys(options.inputs).length > 0) {
		writeFileSync(join(localStage, 'inputs.json'), JSON.stringify(options.inputs, null, 2) + '\n', {
			mode: 0o600
		});
		hasInputs = true;
	}
	let findingsBase: string | undefined;
	if (options.findingsFile) {
		if (!existsSync(options.findingsFile)) {
			throw Object.assign(
				new Error(`E_REQUIRED_INPUT_MISSING: --findings-file not found: ${options.findingsFile}`),
				{ code: 'E_REQUIRED_INPUT_MISSING' }
			);
		}
		findingsBase = basename(options.findingsFile);
		copyFileSync(options.findingsFile, join(localStage, findingsBase));
	}
	const resolvedBase = resolveLocalBaseDir(options);
	let hasBaseDir = false;
	if (resolvedBase) {
		cpSync(resolvedBase, join(localStage, 'base'), { recursive: true });
		hasBaseDir = true;
		const baseReceiptSrc = [
			join(resolvedBase, 'run-receipt.json'),
			join(options.outDir, 'run-receipt.json')
		].find((p) => existsSync(p));
		if (baseReceiptSrc) {
			copyFileSync(baseReceiptSrc, join(localStage, 'base-receipt.json'));
		}
		const pin = extractRemotePlanPin(options.inputs);
		if (pin?.planSha256 && baseReceiptSrc) {
			try {
				const rawBase = JSON.parse(readFileSync(baseReceiptSrc, 'utf8')) as Record<string, unknown>;
				const basePlanSha =
					typeof rawBase['planSha256'] === 'string'
						? rawBase['planSha256']
						: Array.isArray(rawBase['steps'])
							? (rawBase['steps'] as Array<Record<string, unknown>>).find(
									(s) => typeof s?.['planSha256'] === 'string'
								)?.['planSha256']
							: undefined;
				if (typeof basePlanSha === 'string' && basePlanSha && basePlanSha !== pin.planSha256) {
					throw Object.assign(
						new Error(
							`E_BASE_PLAN_SHA_MISMATCH: --base receipt planSha256=${basePlanSha} != pin planSha256=${pin.planSha256}`
						),
						{ code: 'E_BASE_PLAN_SHA_MISMATCH' }
					);
				}
			} catch (err) {
				if (err && typeof err === 'object' && (err as { code?: string }).code === 'E_BASE_PLAN_SHA_MISMATCH') {
					throw err;
				}
			}
		}
	}
	let hasPriorResume = false;
	if (options.resume) {
		const priorDir = join(localStage, 'prior');
		for (const file of ['resume-state.json', 'run-receipt.json', 'plans.bundle']) {
			const src = join(options.outDir, file);
			if (!existsSync(src)) continue;
			mkdirSync(priorDir, { recursive: true });
			copyFileSync(src, join(priorDir, file));
			if (file === 'resume-state.json' || file === 'run-receipt.json') hasPriorResume = true;
		}
		if (!hasPriorResume) {
			throw Object.assign(
				new Error(
					`E_REQUIRED_INPUT_MISSING: --resume requires resume-state.json or run-receipt.json in ${options.outDir}`
				),
				{ code: 'E_REQUIRED_INPUT_MISSING' }
			);
		}
	}
	assertNoSecretFilesInDir(localStage);
	const manifestFiles = hashStagedTree(localStage);
	writeFileSync(
		join(localStage, 'stage-manifest.json'),
		JSON.stringify({ version: 1, files: manifestFiles }, null, 2) + '\n',
		{ mode: 0o600 }
	);
	return { localStage, hasInputs, findingsBase, hasBaseDir, hasPriorResume, manifestFiles };
}

function buildRemoteRunFactoryCmd(
	options: RemoteBuildHostRunOptions,
	remoteRepoDir: string,
	remoteRunDir: string,
	expectedCommit: string,
	staged: { hasInputs: boolean; findingsBase?: string; hasBaseDir: boolean; hasPriorResume: boolean }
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
	if (staged.hasBaseDir) args.push('--base', `"$HOME/${remoteRunDir}/in/base"`);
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
		`WORK_REPO="$HOME/${remoteRepoDir}"`,
		'CHILD_PID=""',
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
		'}',
		'trap "terminate_child; exit 129" HUP',
		'trap "terminate_child; exit 130" INT',
		'trap "terminate_child; exit 143" TERM',
		'trap terminate_child EXIT',
		'remote_head=$(git -C "$WORK_REPO" rev-parse HEAD 2>/dev/null || true)',
		`[ "$remote_head" = ${quoted(expectedCommit)} ] || { echo "E_COMMIT_MISMATCH: expected=${expectedCommit} remote=$remote_head" >&2; exit 2; }`,
		'[ -z "$(git -C "$WORK_REPO" --no-optional-locks status --porcelain 2>/dev/null)" ] || { echo "E_REMOTE_REPO_DIRTY: $WORK_REPO has uncommitted changes" >&2; exit 3; }',
		`[ -f "$WORK_REPO/${REMOTE_BUILD_CLI_ENTRY}" ] || { echo "E_CLI_ENTRY_MISSING: $WORK_REPO/${REMOTE_BUILD_CLI_ENTRY} not found" >&2; exit 5; }`,
		`printf "%s\\n" "$actual_host" > "$HOME/${remoteRunDir}/out/.ran-on"`,
		'export PATH="$HOME/.bun/bin:$HOME/.local/bin:/opt/homebrew/bin:$PATH"',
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
		'exit $rc'
	];
	return `/bin/bash -c ${quoted(lines.join('\n'))}`;
}

function last40Lines(stdout: Buffer, stderr: string): string[] {
	const combined = `${stdout.toString('utf8')}\n${stderr}`.replace(/\r\n/g, '\n').trimEnd();
	if (!combined) return [];
	return combined.split('\n').slice(-40);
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
				const buildSlot = await acquireTestHostSlot({
					hosts: [{ host, places: 1, capabilities: ['render', 'headless'], released: true }],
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
				let staged: ReturnType<typeof stageRemoteBuildInputs> | undefined;
				let createdRemote = false;
				try {
					staged = stageRemoteBuildInputs(options);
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
					if (createdRemote) {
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
 * End-to-end remote smoke check with ZERO model calls: verifies host identity (exit 97),
 * exact commit, clean repo, CLI entry file loads, isUiPartTesterHost() is true on MB2
 * (no self-lease), agy sign-in status, staged inputs, factory spec, and optional tracker item.
 */
export async function smokeRemoteBuildHost(
	options: Omit<RemoteBuildHostRunOptions, 'model'> & { model?: string }
): Promise<RemoteBuildHostSmokeResult> {
	const env = options.env ?? process.env;
	const host = assertSafeRemoteBuildHost(options.host, env);
	const runId = requireHostWorkLeaseRunId(env);
	const cwd = options.cwd ?? process.cwd();
	const exec = options.exec ?? defaultExec();
	const remoteRepoDir = assertSafeRemoteBuildRepoDir(
		options.remoteRepoDir ?? REMOTE_BUILD_DEFAULT_REPO_DIR
	);
	const expectedCommit = resolveExpectedRemoteCommit(cwd, options.expectedCommit);
	const staged = stageRemoteBuildInputs({ ...options, model: options.model ?? 'gemini-4-hydrogen:medium' });
	const remoteRunId = `build-${randomBytes(6).toString('hex')}-${randomBytes(6).toString('hex')}`;
	const remoteRunFolder = assertSafeRemoteBuildRunFolder(`${REMOTE_BUILD_STAGE_ROOT}/${remoteRunId}`);
	const trackerItemId =
		options.trackerItem?.trim() ||
		(typeof options.inputs?.trackerItem === 'string' ? options.inputs.trackerItem.trim() : '');
	const planFile = options.planPath ?? `designs/factories/${options.factoryName}/factory.json`;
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
				`mkdir -p "$HOME/${REMOTE_BUILD_STAGE_ROOT}" && mkdir "$HOME/${remoteRunFolder}" && mkdir "$HOME/${remoteRunFolder}/in"`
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

		const smokeLines = [
			'set -u',
			...buildRemoteHostIdentityGuardLines(host),
			`WORK_REPO="$HOME/${remoteRepoDir}"`,
			'export PATH="$HOME/.bun/bin:$HOME/.local/bin:/opt/homebrew/bin:$PATH"',
			'cd "$WORK_REPO"',
			'cli_ok=0',
			`if [ -f ${quoted(REMOTE_BUILD_CLI_ENTRY)} ] && bun ${quoted(REMOTE_BUILD_CLI_ENTRY)} build run-factory --help >/dev/null 2>&1; then cli_ok=1; fi`,
			'tester_ok=0',
			'if bun -e "import { isUiPartTesterHost } from \'./src/commands/development-tooling/factory-command/factoryRunUiPartHost\'; process.exit(isUiPartTesterHost() ? 0 : 1)" >/dev/null 2>&1; then tester_ok=1; fi',
			`spec_ok=0; if [ -f ${quoted(planFile)} ]; then spec_ok=1; fi`,
			'manifest_ok=0',
			`if [ -f "$HOME/${remoteRunFolder}/in/stage-manifest.json" ]; then manifest_ok=1; fi`,
			...(staged.hasBaseDir
				? [
						'base_ok=0',
						`if [ -d "$HOME/${remoteRunFolder}/in/base" ]; then base_ok=1; fi`
					]
				: ['base_ok=1']),
			...(trackerItemId
				? [
						'tracker_ok=0',
						`if tracker show ${quoted(trackerItemId)} >/dev/null 2>&1; then tracker_ok=1; fi`
					]
				: ['tracker_ok=1']),
			'printf "RAN_ON=%s\\nCLI_OK=%s\\nTESTER_OK=%s\\nSPEC_OK=%s\\nMANIFEST_OK=%s\\nBASE_OK=%s\\nTRACKER_OK=%s\\n" "$actual_host" "$cli_ok" "$tester_ok" "$spec_ok" "$manifest_ok" "$base_ok" "$tracker_ok"'
		];
		const smokeRes = await runUnderLease(
			buildHostWorkSshArgv(host, `/bin/bash -c ${quoted(smokeLines.join('\n'))}`),
			{ cwd, runId, exec, timeoutMs: 60_000 }
		);
		if (smokeRes.code !== 0) {
			throw Object.assign(
				new Error(`Smoke check failed on ${host} (exit ${smokeRes.code}): ${smokeRes.stderr.trim()}`),
				{ code: smokeRes.code === 97 ? 'E_WRONG_REMOTE_HOST' : 'E_SMOKE_FAILED', exitCode: smokeRes.code }
			);
		}
		const kv = new Map<string, string>();
		for (const line of smokeRes.stdout.toString('utf8').split(/\r?\n/)) {
			const idx = line.indexOf('=');
			if (idx > 0) kv.set(line.slice(0, idx).trim(), line.slice(idx + 1).trim());
		}
		const ranOn = kv.get('RAN_ON') ?? '';
		if (ranOn !== host) {
			throw Object.assign(new Error(`E_WRONG_REMOTE_HOST: smoke ran on "${ranOn}" instead of "${host}"`), {
				code: 'E_WRONG_REMOTE_HOST',
				exitCode: 97
			});
		}
		const cliEntryOk = kv.get('CLI_OK') === '1';
		const isTesterHost = kv.get('TESTER_OK') === '1';
		const factorySpecOk = kv.get('SPEC_OK') === '1';
		const manifestOk = kv.get('MANIFEST_OK') === '1';
		const baseStagedOk = kv.get('BASE_OK') !== '0';
		const trackerItemOk = kv.get('TRACKER_OK') === '1';
		return {
			ok:
				cliEntryOk &&
				isTesterHost &&
				probe.agySignedIn &&
				probe.loadBelow15 &&
				factorySpecOk &&
				manifestOk &&
				baseStagedOk &&
				trackerItemOk,
			host,
			ranOn,
			commit: expectedCommit,
			cliEntry: REMOTE_BUILD_CLI_ENTRY,
			cliEntryOk,
			isTesterHost,
			agySignedIn: probe.agySignedIn,
			...(trackerItemId ? { trackerItem: trackerItemId } : {}),
			trackerItemOk,
			factorySpecOk,
			...(pin ? { planCommit: pin.planCommit, planTransferred } : {}),
			planCommitOk: true,
			baseStagedOk,
			stagedFiles: staged.manifestFiles.length,
			load1: probe.load1,
			modelCalls: 0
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
