// Primary-side runner for the remote UI part transport. Spawns only
// the pinned tracker host-work argv (no shell), strips META_API_KEY from the
// child env, stages a hash-verified bundle, executes the fixed plan and
// copies the re-verified screenshots back under the caller's run directory.
// Dry-run: stage a bundle and inspect plan argv; without a runner the
// transport executor refuses instead of going live.
import {
	cpSync,
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	writeFileSync
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import { isTrackerTransientError, runTrackerHostWorkWithRetry } from './factoryRunTrackerRetry';
import { resolveUiPartTransportHost } from './factoryRunUiPartHost';
import {
	isUiPartTransportRecord,
	requireUiPartTransport,
	uiPartTransportDigest,
	uiPartTransportSha256,
	UI_PART_REMOTE_RUNNER
} from './factoryRunUiPartTransport';
import { disposeUiPartStage, stageUiPartBundle } from './factoryRunUiPartTransportPlan';
import {
	executeUiPartTransport,
	checkShotBoundMeta,
	verifyUiPartReturnedProof
} from './factoryRunUiPartTransportExecute';
import {
	createSingleSshTrackerRunner,
	executeUiPartSingleSshTransport,
	type SingleSshRunner
} from './factoryRunUiPartSingleSsh';
import type {
	UiPartTransportInput,
	UiPartTransportPlan,
	UiPartTransportRunner
} from './factoryRunUiPartTransport.types';

const requireTransport: typeof requireUiPartTransport = requireUiPartTransport;
const sha256 = uiPartTransportSha256;

export type UiPartCommandOptions = {
	cwd: string;
	timeoutMs: number;
	maxBuffer: number;
	env: Record<string, string | undefined>;
};
export type UiPartCommand = (
	command: string,
	args: string[],
	options: UiPartCommandOptions
) => Promise<{ code: number; stdout: Buffer; stderr: string }>;

function checkArgv(argv: string[]) {
	const prefix = ['tracker', 'host-work', 'ssh', resolveUiPartTransportHost(), '--'];
	requireTransport(Array.isArray(argv), 'Transport argv refused');
	requireTransport(
		prefix.every((value, index) => argv[index] === value),
		'Transport argv host refused'
	);
	requireTransport(!argv.some((arg) => arg === '--delete'), 'Delete flag refused');
	requireTransport(!argv.some((arg) => arg === '--force' || arg === '-f'), 'Force flag refused');
	requireTransport(
		argv.every(
			(arg) =>
				typeof arg === 'string' &&
				arg.length > 0 &&
				![...arg].some((ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127)
		),
		'Transport argv malformed'
	);
}

function requireTrackerRunId(env: Record<string, string | undefined>): string {
	const value = env['TRACKER_RUN_ID'];
	requireTransport(
		typeof value === 'string' && /^[1-9]\d*$/.test(value),
		'TRACKER_RUN_ID must be a positive integer'
	);
	return value;
}

/** Real runner: `tracker host-work ssh <host> -- ...` with no shell. */
export function createTrackerUiPartRunner(
	options: {
		command?: UiPartCommand;
		cwd?: string;
		env?: Record<string, string | undefined>;
		retryDelaysMs?: readonly number[];
		sleep?: (ms: number) => Promise<void>;
	} = {}
) {
	const bounded = new BoundedCommandAdapter();
	const command: UiPartCommand =
		options.command ?? ((cmd, args, opts) => bounded.run(cmd, args, opts));
	const runner: UiPartTransportRunner = async (argv) => {
		checkArgv(argv);
		const runId = requireTrackerRunId(options.env ?? process.env);
		const runOnce = () =>
			command('tracker', argv.slice(1), {
				cwd: options.cwd ?? process.cwd(),
				timeoutMs: 600_000,
				maxBuffer: 8 * 1024 * 1024,
				env: { META_API_KEY: undefined, TRACKER_RUN_ID: runId }
			});
		const isRemoteRun = argv.some((arg) => arg.includes(UI_PART_REMOTE_RUNNER));
		const result = isRemoteRun
			? await runOnce()
			: await runTrackerHostWorkWithRetry(runOnce, {
					delaysMs: options.retryDelaysMs,
					sleep: options.sleep
				});
		return {
			exitCode: result.code,
			stdout: result.stdout.toString('utf8'),
			stderr: result.stderr
		};
	};
	return runner;
}

/** Trusted in-process wiring only. Request JSON never supplies these values. */
export type BoundUiPartTesterDeps = {
	direct?: (
		root: string,
		request: Record<string, unknown>,
		outDir?: string
	) => Promise<Record<string, unknown>>;
	isTesterHost?: () => boolean;
	runner?: UiPartTransportRunner;
	remoteRepoDir?: string;
	commandCommit?: string;
	env?: Record<string, string | undefined>;
};

/** Pick the exact transport inputs from bag-bound proof; host keys refuse. */
export function uiPartTransportInputFromBag(
	inputs: Record<string, unknown>,
	request: Record<string, unknown>
): UiPartTransportInput {
	for (const key of ['host', 'runner', 'localRepoRoot', 'remoteRepoDir', 'transportRunner'])
		requireTransport(!(key in inputs), 'Host bypass refused');
	const pick = (key: string) => (request[key] !== undefined ? request[key] : inputs[key]);
	const visualFixture = pick('visualFixture');
	const state = pick('state');
	const stateBatch = pick('stateBatch');
	const projectId = pick('projectId');
	return {
		part: request.part as string,
		target: request.target as string,
		planCommit: inputs.planCommit as string,
		planSha256: inputs.planSha256 as string,
		...(inputs.planPath !== undefined ? { planPath: inputs.planPath as string } : {}),
		...(inputs.uiTheme !== undefined ? { uiTheme: inputs.uiTheme as 'light' | 'dark' } : {}),
		'prepared-targets': inputs['prepared-targets'] as UiPartTransportInput['prepared-targets'],
		'judge-rows': inputs['judge-rows'] as UiPartTransportInput['judge-rows'],
		'ui-part-code': inputs['ui-part-code'] as string,
		'module-test-result': inputs[
			'module-test-result'
		] as UiPartTransportInput['module-test-result'],
		...(visualFixture !== undefined ? { visualFixture } : {}),
		...(state !== undefined ? { state: state as string } : {}),
		...(stateBatch !== undefined
			? { stateBatch: stateBatch as UiPartTransportInput['stateBatch'] }
			: {}),
		...(projectId !== undefined ? { projectId: projectId as string } : {})
	};
}

type ReturnedShot = {
	path: string;
	width: number;
	height: number;
	sha256: string;
	[key: string]: unknown;
};

const RETURNED_META_KEYS = [
	'targetKind',
	'targetId',
	'target',
	'state',
	'viewport',
	'bytes',
	'capturedAt',
	'capturedHost',
	'buildId',
	'projectId',
	'codeSha256',
	'planSha256',
	'fullPageWidth',
	'fullPageHeight',
	'fullPageSha256'
] as const;

function returnedShotMeta(shot: Record<string, unknown>) {
	const extra: Record<string, unknown> = {};
	for (const key of RETURNED_META_KEYS) {
		const value = shot[key];
		if (typeof value === 'string' || typeof value === 'number') extra[key] = value;
	}
	return extra;
}

function copyReturned(plan: UiPartTransportPlan, proof: Record<string, unknown>, outDir: string) {
	verifyUiPartReturnedProof(plan.manifest, proof);
	const returned = join(plan.stageDir, 'returned');
	mkdirSync(outDir, { recursive: true });
	requireTransport(lstatSync(outDir).isDirectory(), 'Run directory is unsafe');
	const raw = proof['screenshots'];
	requireTransport(Array.isArray(raw) && raw.length > 0, 'Returned proof lacks screenshots');
	const base = {
		part: proof['part'],
		target: proof['target'],
		planSha256: proof['planSha256'],
		codeSha256: proof['codeSha256'],
		rowSha256: proof['rowSha256'],
		...(plan.manifest.visualFixtureSha256
			? { visualFixtureSha256: plan.manifest.visualFixtureSha256 }
			: {}),
		...(plan.manifest.stateSha256 ? { stateSha256: plan.manifest.stateSha256 } : {}),
		...(plan.manifest.stateBatchSha256
			? { stateBatchSha256: plan.manifest.stateBatchSha256 }
			: {}),
		...(plan.manifest.projectIdSha256 ? { projectIdSha256: plan.manifest.projectIdSha256 } : {})
	};
	const groups = new Map<string, { dir: string; shots: ReturnedShot[] }>();
	const screenshots: ReturnedShot[] = raw.map((shot) => {
		requireTransport(isUiPartTransportRecord(shot), 'Returned screenshot is malformed');
		checkShotBoundMeta(shot, plan.manifest);
		const { path, width, height, sha256: shotHash } = shot;
		requireTransport(
			typeof path === 'string' &&
				typeof width === 'number' &&
				typeof height === 'number' &&
				uiPartTransportDigest.test(String(shotHash)),
			'Returned screenshot is malformed'
		);
		const bytes = readFileSync(join(returned, path));
		requireTransport(sha256(bytes) === shotHash, 'Returned screenshot digest mismatch');
		const groupKey = dirname(path);
		let group = groups.get(groupKey);
		if (!group) {
			group = { dir: mkdtempSync(join(outDir, 'part-')), shots: [] };
			groups.set(groupKey, group);
		}
		const dest = join(group.dir, basename(path));
		writeFileSync(dest, bytes, { flag: 'wx' });
		requireTransport(sha256(readFileSync(dest)) === shotHash, 'Copied screenshot digest mismatch');
		let destFull: string | undefined;
		if (typeof shot['fullPagePath'] === 'string' && typeof shot['fullPageSha256'] === 'string') {
			const fullBytes = readFileSync(join(returned, shot['fullPagePath']));
			requireTransport(
				sha256(fullBytes) === shot['fullPageSha256'],
				'Returned full-page screenshot digest mismatch'
			);
			destFull = join(group.dir, basename(shot['fullPagePath']));
			writeFileSync(destFull, fullBytes, { flag: 'wx' });
			requireTransport(
				sha256(readFileSync(destFull)) === shot['fullPageSha256'],
				'Copied full-page screenshot digest mismatch'
			);
		}
		const copied: ReturnedShot = {
			...returnedShotMeta(shot),
			path: dest,
			...(destFull ? { fullPagePath: destFull } : {}),
			width,
			height,
			sha256: String(shotHash)
		};
		group.shots.push(copied);
		return copied;
	});
	for (const group of groups.values()) {
		writeFileSync(
			join(group.dir, basename(String(base.target), '.svelte') + '.json'),
			JSON.stringify({ ...base, screenshots: group.shots }, null, 2),
			{ flag: 'wx' }
		);
	}
	return { ok: true as const, passed: true as const, ...base, screenshots };
}

function copyFailedShots(stageDir: string, outDir: string) {
	const returned = join(stageDir, 'returned');
	if (!existsSync(returned)) return;
	for (const name of readdirSync(returned)) {
		if (name !== 'failed-states' && !name.startsWith('failed-')) continue;
		mkdirSync(outDir, { recursive: true });
		cpSync(join(returned, name), join(outDir, name), { recursive: true, force: true });
	}
}

const REMOTE_TRANSIENT_MAX_ATTEMPTS = 3;

const SINGLE_SSH_NON_FALLBACK_RE =
	/UI part remote failed|Command commit mismatch|Remote stage dir already exists|Returned tar (?:entry|absolute path|traversal path) refused/i;
const SINGLE_SSH_TRANSPORT_ERR_RE =
	/in\.tar (?:truncated|sha256 mismatch)|Returned tar (?:truncated|sha256 mismatch|header)|Missing returned result|Transport step failed: push-plan-commit|\bssh\b|broken pipe|connection closed|connection reset/i;

/** True only for single-SSH transport/wire errors — never for failed UI/eye/contract checks. */
export function isSingleSshFallbackableTransportError(error: unknown): boolean {
	if (!(error instanceof Error)) return false;
	const rec = error as Error & { stderr?: unknown; exitCode?: unknown; transportStep?: unknown };
	const text = `${error.message} ${typeof rec.stderr === 'string' ? rec.stderr : ''}`;
	if (SINGLE_SSH_NON_FALLBACK_RE.test(text)) return false;
	if (rec.exitCode === 2 || rec.exitCode === 5) return false;
	if (rec.exitCode === 255 || rec.transportStep === 'push-plan-commit') return true;
	return SINGLE_SSH_TRANSPORT_ERR_RE.test(text) || isTrackerTransientError(text);
}

/** Stage, execute over remote render host and copy verified screenshots home. Stage always disposed. */
export async function runUiPartOverTransport(
	input: UiPartTransportInput,
	options: {
		outDir: string;
		localRepoRoot?: string;
		runner?: UiPartTransportRunner;
		singleSshRunner?: SingleSshRunner;
		remoteRepoDir?: string;
		commandCommit?: string;
		env?: Record<string, string | undefined>;
	}
): Promise<Record<string, unknown>> {
	const env = options.env ?? process.env;
	const legacyRunner = options.runner ?? createTrackerUiPartRunner({ env });
	const useSingleSshDefault =
		Boolean(options.commandCommit) && (Boolean(options.singleSshRunner) || !options.runner);

	if (useSingleSshDefault && options.commandCommit) {
		const singleRunner = options.singleSshRunner ?? createSingleSshTrackerRunner({ env });
		const staged = stageUiPartBundle(input, {
			localRepoRoot: options.localRepoRoot,
			remoteRepoDir: options.remoteRepoDir,
			commandCommit: options.commandCommit
		});
		let shouldFallback = false;
		try {
			const singleOut = await executeUiPartSingleSshTransport(staged.plan, singleRunner, {
				commandCommit: options.commandCommit,
				env
			});
			return {
				...copyReturned(staged.plan, singleOut.proof, options.outDir),
				transportRoute: 'single-ssh'
			};
		} catch (singleErr) {
			copyFailedShots(staged.stageDir, options.outDir);
			if (!isSingleSshFallbackableTransportError(singleErr)) {
				throw singleErr;
			}
			shouldFallback = true;
		} finally {
			if (existsSync(staged.stageDir)) disposeUiPartStage(staged.stageDir);
		}
		if (shouldFallback) {
			return runLegacyMultiSshLoop(input, options, legacyRunner, env, 'legacy-multi-ssh-fallback');
		}
	}
	return runLegacyMultiSshLoop(input, options, legacyRunner, env, 'legacy-multi-ssh');
}

async function runLegacyMultiSshLoop(
	input: UiPartTransportInput,
	options: {
		outDir: string;
		localRepoRoot?: string;
		remoteRepoDir?: string;
		commandCommit?: string;
	},
	runner: UiPartTransportRunner,
	env: Record<string, string | undefined>,
	transportRoute: 'legacy-multi-ssh' | 'legacy-multi-ssh-fallback'
): Promise<Record<string, unknown>> {
	for (let attempt = 1; attempt <= REMOTE_TRANSIENT_MAX_ATTEMPTS; attempt += 1) {
		const staged = stageUiPartBundle(input, {
			localRepoRoot: options.localRepoRoot,
			remoteRepoDir: options.remoteRepoDir,
			commandCommit: options.commandCommit
		});
		try {
			const outcome = await executeUiPartTransport(staged.plan, runner, { env });
			return {
				...copyReturned(staged.plan, outcome.proof, options.outDir),
				transportRoute
			};
		} catch (error) {
			const transportStep = error instanceof Error ? (error as { transportStep?: string }).transportStep : undefined;
			const stderr = error instanceof Error ? String((error as { stderr?: unknown }).stderr ?? '') : '';
			if (
				attempt < REMOTE_TRANSIENT_MAX_ATTEMPTS &&
				transportStep === 'run-remote' &&
				isTrackerTransientError(stderr)
			) {
				continue;
			}
			const pullOut = staged.plan.steps.find((s) => s.id === 'fetch-result');
			if (pullOut && transportStep === 'run-remote') {
				try {
					await runner([...pullOut.argv]);
					copyFailedShots(staged.stageDir, options.outDir);
				} catch {
					/* best-effort failed screenshot retrieval */
				}
			}
			throw error;
		} finally {
			if (existsSync(staged.stageDir)) disposeUiPartStage(staged.stageDir);
		}
	}
	throw new Error('Transport exhausted attempts');
}
