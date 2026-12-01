// @harness-uid u_rw64iex44n
import { createInterface } from 'node:readline';
import { StringDecoder } from 'node:string_decoder';
import type { TaskRunInput } from '../../../repositories/agents-providers/ModuleTaskRepository.types';
import type { TaskProcessResult } from '../ModuleTaskRunnerAdapter.types';
import type { ProviderSessionAdapter } from '../ProviderSessionAdapter';
import type { ProviderRequestGate } from './ProviderRequestGate';
import { TaskOutputOverflowError, type TaskChild } from './taskProcess.types';
import { processMonitor, killGroup } from './taskProcessMonitor';
import { parsePositiveIntegerEnvironmentValue } from './taskProcess';

const defaultCloseGraceMs = 2_000;

export interface CollectTaskOptions {
	gate?: ProviderRequestGate;
	closeGraceMs?: number;
}

export function collectTaskProcess(
	child: TaskChild,
	input: TaskRunInput,
	meter: ProviderSessionAdapter,
	options: CollectTaskOptions = {}
): Promise<TaskProcessResult> {
	const controller = processMonitor(child, input, meter, options.gate);
	const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
	lines.on('line', (line) => {
		meter.event(line);
		if (input.provider === 'claude') controller.sample();
	});
	const output = captureOutput(child, input.onOutput);
	child.stderr.resume();
	child.stdin.on('error', () => {});
	return awaitSettlement(child, input, {
		controller,
		lines,
		meter,
		output,
		gate: options.gate,
		closeGraceMs: options.closeGraceMs ?? defaultCloseGraceMs
	});
}

function captureOutput(child: TaskChild, onOutput?: () => void) {
	const decoder = new StringDecoder('utf8');
	const limit = parsePositiveIntegerEnvironmentValue(process.env.HARNESS_TASK_OUTPUT_BYTES, 8e6);
	let stdout = '';
	let overflow = false;
	child.stdout.on('data', (chunk: Buffer) => {
		if (overflow) return;
		stdout += decoder.write(chunk);
		if (stdout.length <= limit) {
			try {
				onOutput?.();
			} catch {
				/* A progress observer cannot swallow the output or exit. */
			}
			return;
		}
		overflow = true;
		killGroup(child);
	});
	return { text: () => stdout + decoder.end(), overflow: () => overflow };
}

function awaitSettlement(
	child: TaskChild,
	input: TaskRunInput,
	context: {
		controller: ReturnType<typeof processMonitor>;
		lines: ReturnType<typeof createInterface>;
		meter: ProviderSessionAdapter;
		output: ReturnType<typeof captureOutput>;
		gate?: ProviderRequestGate;
		closeGraceMs: number;
	}
): Promise<TaskProcessResult> {
	return new Promise((resolve, reject) => {
		let launchError: Error | undefined;
		let settled = false;
		let graceTimer: ReturnType<typeof setTimeout> | undefined;
		const finish = (code: number | null) => {
			if (settled) return;
			settled = true;
			if (graceTimer) clearTimeout(graceTimer);
			input.signal.removeEventListener('abort', onAbort);
			context.lines.close();
			const stop = context.controller.close();
			if (launchError) reject(launchError);
			else if (context.output.overflow() && !stop)
				reject(new TaskOutputOverflowError('Task CLI output exceeded its bound.'));
			else
				resolve({
					code: code ?? 1,
					stdout: context.output.text(),
					observation: context.meter.summary(),
					preRequestEstimateTokens: context.gate?.blockedEstimate,
					stop
				});
		};
		const scheduleGrace = (code: number | null) => {
			if (settled || graceTimer) return;
			graceTimer = setTimeout(() => {
				child.stdout.destroy();
				child.stderr.destroy();
				finish(code);
			}, context.closeGraceMs);
		};
		const onAbort = () => scheduleGrace(1);
		input.signal.addEventListener('abort', onAbort, { once: true });
		child.once('error', (error) => {
			launchError = error;
		});
		child.once('exit', (code) => scheduleGrace(code));
		child.once('close', (code) => finish(code));
		child.stdin.end(input.provider === 'gemini' ? undefined : input.prompt);
	});
}
