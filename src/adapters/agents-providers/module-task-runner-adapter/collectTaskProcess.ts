// @harness-uid u_rw64iex44n
import { createInterface } from 'node:readline';
import { StringDecoder } from 'node:string_decoder';
import type { TaskRunInput } from '../../../repositories/agents-providers/ModuleTaskRepository.types';
import type { TaskProcessResult, TaskPublicEvent } from '../ModuleTaskRunnerAdapter.types';
import type { ProviderSessionAdapter } from '../ProviderSessionAdapter';
import type { CollectTaskOptions, TaskSettlement } from './collectTaskProcess.types';
import { TaskOutputOverflowError, type TaskChild } from './taskProcess.types';
import { processMonitor, killGroup, stopTaskTree } from './taskProcessMonitor';
import { parsePositiveIntegerEnvironmentValue } from './taskProcess';

const defaultCloseGraceMs = 2_000;
/**
 * `claude -p` prints its `result` event when the answer is final, then stays open for as long
 * as a command the worker left in the background runs: 9 minutes in build run 106. A session
 * still open this long after its result is ended, with those commands.
 */
const defaultResultGraceMs = 5_000;

export type { CollectTaskOptions } from './collectTaskProcess.types';

export function collectTaskProcess(
	child: TaskChild,
	input: TaskRunInput,
	meter: ProviderSessionAdapter,
	options: CollectTaskOptions = {}
): Promise<TaskProcessResult> {
	const controller = processMonitor(child, input, meter, options.gate);
	const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
	const quiet = quietAtStop(input.signal);
	lines.on('line', (line) => {
		meter.event(line);
		quiet.heard();
		controller.heard();
		if (input.provider === 'claude') controller.sample();
	});
	const output = captureOutput(child);
	child.stderr.resume();
	child.stdin.on('error', () => {});
	return awaitSettlement(child, input, {
		controller,
		lines,
		meter,
		output,
		quiet,
		gate: options.gate,
		closeGraceMs: options.closeGraceMs ?? defaultCloseGraceMs,
		resultGraceMs: options.resultGraceMs ?? defaultResultGraceMs
	});
}

/**
 * How long the CLI had printed no line when its turn was stopped from outside: the time of its
 * last line (of its start, before any) against the time of the stop. A reviewer cut mid-thought
 * was printing until then; a stream that stood still had gone quiet long before (#1444).
 */
function quietAtStop(signal: AbortSignal) {
	let [last, quietMs] = [performance.now(), undefined as number | undefined];
	const stopped = () => void (quietMs = performance.now() - last);
	signal.addEventListener('abort', stopped, { once: true });
	return {
		heard: () => void (last = performance.now()),
		clear: () => signal.removeEventListener('abort', stopped),
		ms: () => quietMs
	};
}

function captureOutput(child: TaskChild) {
	const decoder = new StringDecoder('utf8');
	const limit = parsePositiveIntegerEnvironmentValue(process.env.HARNESS_TASK_OUTPUT_BYTES, 8e6);
	let stdout = '';
	let overflow = false;
	child.stdout.on('data', (chunk: Buffer) => {
		if (overflow) return;
		stdout += decoder.write(chunk);
		if (stdout.length <= limit) return;
		overflow = true;
		killGroup(child);
	});
	return { text: () => stdout + decoder.end(), overflow: () => overflow };
}

function isClaudeAuthFatal(event: TaskPublicEvent): boolean {
	if (event.api_error === 'no_credential' || event.api_error === 'authentication_failed')
		return true;
	if (event.error === 'authentication_failed' || event.error === 'no_credential') return true;
	return (
		typeof event.error === 'object' &&
		event.error !== null &&
		(event.error.type === 'authentication_failed' ||
			event.error.type === 'authentication_error' ||
			event.error.code === 'no_credential')
	);
}

/**
 * The exit code a final Claude worker result stands for; undefined for every other line.
 * Codex and Gemini end by themselves after their last event, and a supervised orchestrator may
 * end a turn to wait for a command it started, so those sessions are left to end by themselves.
 */
function finalResultCode(input: TaskRunInput, line: string): number | undefined {
	if (input.provider !== 'claude' || input.supervision) return undefined;
	if (
		!line.includes('"type":"result"') &&
		!line.includes('authentication_failed') &&
		!line.includes('no_credential')
	)
		return undefined;
	try {
		const event = JSON.parse(line) as TaskPublicEvent;
		if (event.type === 'result') return Number(event.is_error === true);
		return isClaudeAuthFatal(event) ? 1 : undefined;
	} catch {
		return undefined;
	}
}

function settledResult(
	context: TaskSettlement,
	code: number | null,
	stop: TaskProcessResult['stop']
): TaskProcessResult {
	const quietMs = stop === 'interrupted' ? context.quiet.ms() : undefined;
	return {
		code: code ?? 1,
		stdout: context.output.text(),
		observation: context.meter.summary(),
		preRequestEstimateTokens: context.gate?.blockedEstimate,
		stop,
		...(quietMs === undefined ? {} : { quietMs })
	};
}

function awaitSettlement(
	child: TaskChild,
	input: TaskRunInput,
	context: TaskSettlement
): Promise<TaskProcessResult> {
	return new Promise((resolve, reject) => {
		let launchError: Error | undefined;
		let settled = false;
		let graceTimer: ReturnType<typeof setTimeout> | undefined;
		let resultTimer: ReturnType<typeof setTimeout> | undefined;
		const result: { code?: number; ended?: number } = {};
		const finish = (code: number | null) => {
			if (settled) return;
			settled = true;
			clearTimeout(graceTimer);
			clearTimeout(resultTimer);
			input.signal.removeEventListener('abort', onAbort);
			context.quiet.clear();
			context.lines.close();
			const stop = context.controller.close();
			if (launchError) reject(launchError);
			else if (context.output.overflow() && !stop)
				reject(new TaskOutputOverflowError('Task CLI output exceeded its bound.'));
			else resolve(settledResult(context, result.ended ?? code, stop));
		};
		const scheduleGrace = (code: number | null) => {
			if (settled || graceTimer) return;
			graceTimer = setTimeout(() => {
				child.stdout.destroy();
				child.stderr.destroy();
				finish(code);
			}, context.closeGraceMs);
		};
		// A child that exited or an aborted turn is settling already and keeps its own outcome.
		const endSession = () => {
			if (settled || graceTimer) return;
			result.ended = result.code;
			void stopTaskTree(child);
			scheduleGrace(null);
		};
		const onAbort = () => scheduleGrace(1);
		input.signal.addEventListener('abort', onAbort, { once: true });
		context.lines.on('line', (line) => {
			result.code = finalResultCode(input, line) ?? result.code;
			if (result.code !== undefined) resultTimer ??= setTimeout(endSession, context.resultGraceMs);
		});
		child.once('error', (error) => {
			launchError = error;
		});
		child.once('exit', (code) => scheduleGrace(code));
		child.once('close', (code) => finish(code));
		child.stdin.end(input.provider === 'gemini' ? undefined : input.prompt);
	});
}
