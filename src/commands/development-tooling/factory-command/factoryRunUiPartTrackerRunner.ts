import { createHash } from 'node:crypto';
import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import { isTrackerTransientError, runTrackerHostWorkWithRetry } from './factoryRunTrackerRetry';
import { resolveUiPartTransportHost } from './factoryRunUiPartHost';
import type { UiPartCommand } from './factoryRunUiPartLocalRunner.types';
import { runSshWithConnectionRetry } from './factoryRunUiPartSshRetry';
import { requireUiPartTransport } from './factoryRunUiPartTransport';
import type { UiPartLockedFile, UiPartTransportInput, UiPartTransportRunner } from './factoryRunUiPartTransport.types';
import { companionOwnerSveltePath } from './uiComponentCompanions';
import { resolveLockedBundleSeeds } from './uiWiringBundleMerge';

const requireTransport: typeof requireUiPartTransport = requireUiPartTransport;

function checkArgv(argv: string[], expectedHost?: string) {
	const prefix = ['tracker', 'host-work', 'ssh', expectedHost ?? resolveUiPartTransportHost(), '--'];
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
		host?: string;
		command?: UiPartCommand;
		cwd?: string;
		env?: Record<string, string | undefined>;
		retryDelaysMs?: readonly number[];
		sshRetryDelaysMs?: readonly number[];
		sleep?: (ms: number) => Promise<void>;
	} = {}
) {
	const bounded = new BoundedCommandAdapter();
	const command: UiPartCommand =
		options.command ?? ((cmd, args, opts) => bounded.run(cmd, args, opts));
	const runner: UiPartTransportRunner = async (argv) => {
		checkArgv(argv, options.host);
		const runId = requireTrackerRunId(options.env ?? process.env);
		const runOnce = () =>
			command('tracker', argv.slice(1), {
				cwd: options.cwd ?? process.cwd(),
				timeoutMs: 600_000,
				maxBuffer: 8 * 1024 * 1024,
				env: { META_API_KEY: undefined, TRACKER_RUN_ID: runId }
			});
		const runStep = () =>
			runTrackerHostWorkWithRetry(runOnce, {
				delaysMs: options.retryDelaysMs,
				sleep: options.sleep
			});
		const result = await runSshWithConnectionRetry(runStep, {
			delaysMs: options.sshRetryDelaysMs ?? options.retryDelaysMs,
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

export function resolveTransportLockedFiles(
	inputs: Record<string, unknown>,
	request: Record<string, unknown>,
	root?: string
): UiPartLockedFile[] | undefined {
	const existing = (request.lockedFiles ?? inputs.lockedFiles) as UiPartLockedFile[] | undefined;
	if (Array.isArray(existing) && existing.length > 0) return existing;
	if (!root) return undefined;
	const seeds = resolveLockedBundleSeeds(root, inputs);
	const out: UiPartLockedFile[] = [...seeds.entries()]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([path, seed]) => ({
			path,
			content: seed.content,
			sha256: seed.sha256 || createHash('sha256').update(seed.content).digest('hex')
		}));
	const code = inputs['ui-part-code'];
	const prepared = Array.isArray(inputs['prepared-targets'])
		? (inputs['prepared-targets'] as Array<{ path?: unknown }>)
		: [];
	const validPrepared =
		prepared.length > 0 &&
		prepared.every((r) => Boolean(r && typeof r === 'object' && typeof r.path === 'string' && r.path.length > 0));
	if (typeof code === 'string' && validPrepared) {
		try {
			const parsed = JSON.parse(code) as { files?: Array<{ path?: unknown }> };
			const targetPaths = new Set(prepared.map((r) => String(r.path)));
			const lockedPaths = new Set(out.map((f) => f.path));
			for (const f of parsed.files ?? []) {
				const p = typeof f?.path === 'string' ? f.path : '';
				if (!p || targetPaths.has(p) || lockedPaths.has(p) || companionOwnerSveltePath(p, targetPaths)) continue;
				requireTransport(
					false,
					`Unresolved locked building block "${p}": present in ui-part-code but missing from accepted builds`
				);
			}
		} catch (error) {
			if (error instanceof Error && /Unresolved locked building block/.test(error.message)) throw error;
		}
	}
	return out.length > 0 ? out : undefined;
}

/** Single shared builder for UiPartTransportInput (used by both parent transport and remote stage loader). */
export function buildUiPartTransportInput(
	inputs: Record<string, unknown>,
	request: Record<string, unknown> = inputs,
	options?: { root?: string; checkHostKeys?: boolean }
): UiPartTransportInput {
	if (options?.checkHostKeys) {
		for (const key of ['host', 'runner', 'localRepoRoot', 'remoteRepoDir', 'transportRunner'])
			requireTransport(!(key in inputs), 'Host bypass refused');
	}
	const pick = (key: string) => (request[key] !== undefined ? request[key] : inputs[key]);
	const visualFixture = pick('visualFixture');
	const state = pick('state');
	const stateBatch = pick('stateBatch');
	const filterRules = pick('filterRules');
	const projectId = pick('projectId');
	const lockedFiles = resolveTransportLockedFiles(inputs, request, options?.root);
	return {
		part: pick('part') as string,
		target: pick('target') as string,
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
		...(stateBatch !== undefined ? { stateBatch: stateBatch as UiPartTransportInput['stateBatch'] } : {}),
		...(filterRules !== undefined ? { filterRules: filterRules as UiPartTransportInput['filterRules'] } : {}),
		...(projectId !== undefined ? { projectId: projectId as string } : {}),
		...(lockedFiles !== undefined ? { lockedFiles } : {})
	};
}

/** Pick the exact transport inputs from bag-bound proof; host keys refuse. */
export function uiPartTransportInputFromBag(
	inputs: Record<string, unknown>,
	request: Record<string, unknown>,
	root?: string
): UiPartTransportInput {
	return buildUiPartTransportInput(inputs, request, { root, checkHostKeys: true });
}

const SINGLE_SSH_NON_FALLBACK_RE =
	/UI part remote failed|Command commit mismatch|Remote stage dir already exists|Returned tar (?:entry|absolute path|traversal path) refused/i;
const SINGLE_SSH_TRANSPORT_ERR_RE =
	/in\.tar (?:truncated|sha256 mismatch)|Returned tar (?:truncated|sha256 mismatch|header)|Missing returned result|Transport step failed: push-plan-commit|\bssh\b|broken pipe|connection closed|connection reset/i;

/** True only for single-SSH transport/wire errors — never for failed UI/eye/contract checks. */
export function isSingleSshFallbackableTransportError(error: unknown): boolean {
	if (!(error instanceof Error)) return false;
	const rec = error as Error & { code?: unknown; stderr?: unknown; exitCode?: unknown; transportStep?: unknown };
	if (rec.code === 'HOST_UNREACHABLE') return false;
	const text = `${error.message} ${typeof rec.stderr === 'string' ? rec.stderr : ''}`;
	if (SINGLE_SSH_NON_FALLBACK_RE.test(text)) return false;
	if (rec.exitCode === 2 || rec.exitCode === 5) return false;
	if (rec.exitCode === 255 || rec.transportStep === 'push-plan-commit') return true;
	return SINGLE_SSH_TRANSPORT_ERR_RE.test(text) || isTrackerTransientError(text);
}
