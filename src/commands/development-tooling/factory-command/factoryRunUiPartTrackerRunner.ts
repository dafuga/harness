import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import { isTrackerTransientError, runTrackerHostWorkWithRetry } from './factoryRunTrackerRetry';
import { resolveUiPartTransportHost } from './factoryRunUiPartHost';
import type { UiPartCommand } from './factoryRunUiPartLocalRunner.types';
import { runSshWithConnectionRetry } from './factoryRunUiPartSshRetry';
import { requireUiPartTransport, UI_PART_REMOTE_RUNNER } from './factoryRunUiPartTransport';
import type { UiPartTransportInput, UiPartTransportRunner } from './factoryRunUiPartTransport.types';

const requireTransport: typeof requireUiPartTransport = requireUiPartTransport;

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
		sshRetryDelaysMs?: readonly number[];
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
		const runStep = () =>
			isRemoteRun
				? runOnce()
				: runTrackerHostWorkWithRetry(runOnce, {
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
	const filterRules = pick('filterRules');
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
		...(stateBatch !== undefined ? { stateBatch: stateBatch as UiPartTransportInput['stateBatch'] } : {}),
		...(filterRules !== undefined ? { filterRules: filterRules as UiPartTransportInput['filterRules'] } : {}),
		...(projectId !== undefined ? { projectId: projectId as string } : {})
	};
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
