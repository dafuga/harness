import type { ChildProcess } from 'node:child_process';
import type { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import type { BoundedCommandResult } from '../../../adapters/execution-runtimes/BoundedCommandAdapter.types';
import {
	BoundedCommandFailure,
	timeoutFailure
} from '../../../adapters/execution-runtimes/bounded-command-adapter/commandFailure';
import { CommandTimeoutError } from '../../../adapters/execution-runtimes/bounded-command-adapter/commandFailure.types';
import { modelError } from './factoryRunOutput';

// Begin at each dispatch, outside render, preparation and prior commands. The adapter
// interrupts the child. Also reject late results if its timer was delayed by the event loop.
export function commandDeadline(timeoutMs: number) {
	const start = performance.now();
	const elapsed = () => performance.now() - start;
	function expired(error?: unknown) {
		if (elapsed() > timeoutMs || error instanceof CommandTimeoutError) return true;
		return (
			error instanceof BoundedCommandFailure &&
			error.message === timeoutFailure('codex', timeoutMs).message
		);
	}
	function summary() {
		return `category=timeout deadlineMs=${timeoutMs} elapsedMs=${Math.round(elapsed())}`;
	}
	return { timeoutMs, elapsed, expired, summary };
}

const timeoutMs = 10000;
const required = 'Logged in using ChatGPT';

// Observe lifecycle only. Never copy either stream into a diagnostic or retain the child.
function loginCapture() {
	const evidence = {
		observed: false,
		stdoutEof: false,
		stderrEof: false,
		closed: false,
		signal: false
	};
	function onSpawn(child: ChildProcess) {
		evidence.observed = true;
		child.stdout?.once('end', () => {
			evidence.stdoutEof = true;
		});
		child.stderr?.once('end', () => {
			evidence.stderrEof = true;
		});
		child.once('exit', (_code, signal) => {
			evidence.signal = !!signal;
		});
		child.once('close', () => {
			evidence.closed = true;
		});
	}
	return { evidence, onSpawn };
}

function rejected(error: unknown) {
	if (error instanceof BoundedCommandFailure) {
		if (error.message === 'Command output limit exceeded.') return 'output_limit';
	}
	if (error instanceof Error && 'code' in error && typeof error.code === 'string') {
		if (['ENOENT', 'EACCES', 'ENOEXEC'].includes(error.code)) return 'launch';
		if (['EAGAIN', 'EMFILE', 'ENFILE', 'ENOMEM'].includes(error.code)) return 'resource_limit';
	}
	return 'adapter_error';
}

function outcome(
	login: BoundedCommandResult,
	evidence: ReturnType<typeof loginCapture>['evidence']
) {
	if (evidence.signal) return 'signal';
	if (login.code !== 0) return 'nonzero_exit';
	if (evidence.observed && !(evidence.closed && evidence.stdoutEof && evidence.stderrEof))
		return 'incomplete_capture';
	const status = (login.stderr + login.stdout).trim();
	if (!status) return 'empty_status';
	return status === required ? undefined : 'status_mismatch';
}

function failure(
	category: string,
	deadline: ReturnType<typeof commandDeadline>,
	evidence: ReturnType<typeof loginCapture>['evidence'],
	result?: BoundedCommandResult | BoundedCommandFailure
) {
	const timedOut = category === 'timeout';
	const details = [timedOut ? deadline.summary() : 'category=' + category];
	if (result) {
		if (!evidence.signal && typeof result.code === 'number' && Number.isSafeInteger(result.code))
			details.push('exit=' + result.code);
		details.push(
			'stdoutBytes=' + result.stdout.length,
			'stderrBytes=' + Buffer.byteLength(result.stderr)
		);
	}
	if (evidence.observed)
		details.push(
			'stdoutEof=' + evidence.stdoutEof,
			'stderrEof=' + evidence.stderrEof,
			'closed=' + evidence.closed
		);
	if (!timedOut) details.push('elapsedMs=' + Math.round(deadline.elapsed()));
	const description = timedOut
		? 'Login status timeout.'
		: 'Factory calls require a ChatGPT login in Codex.';
	return modelError(
		timedOut ? 'E_MODEL_LOGIN_TIMEOUT' : 'E_MODEL_AUTH',
		description + ' (' + details.join(' ') + ')'
	);
}

/** One bounded status check per call. Provider execution is never an authentication probe. */
export async function requireLogin(
	command: BoundedCommandAdapter,
	cwd: string,
	env: Record<string, string | undefined>
) {
	const { onSpawn, evidence } = loginCapture();
	const deadline = commandDeadline(timeoutMs);
	let login: BoundedCommandResult;
	try {
		login = await command.run('codex', ['login', 'status'], { cwd, env, timeoutMs, onSpawn });
	} catch (error) {
		const captured = error instanceof BoundedCommandFailure ? error : undefined;
		const category = deadline.expired(error) ? 'timeout' : rejected(error);
		throw failure(category, deadline, evidence, captured);
	}
	const category = deadline.expired() ? 'timeout' : outcome(login, evidence);
	if (category) throw failure(category, deadline, evidence, login);
}
