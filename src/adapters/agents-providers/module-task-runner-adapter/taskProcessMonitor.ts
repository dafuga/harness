// @harness-uid u_rw64iex44n
import { parsePositiveIntegerEnvironmentValue } from './taskProcess';
import { clearInterval, setInterval } from 'node:timers';
import type { TaskRunInput } from '../../../repositories/agents-providers/ModuleTaskRepository.types';
import type { TaskProcessResult } from '../ModuleTaskRunnerAdapter.types';
import type { ProviderSessionAdapter } from '../ProviderSessionAdapter';
import type { ProviderRequestGate } from './ProviderRequestGate';
import type { TaskChild } from './taskProcess.types';
import {
	processDescendants,
	signalProcesses
} from '../../../utils/development-tooling/processDescendants';
import {
	contextPollMs,
	contextStop,
	defaultContextTokens,
	telemetryTimeoutMs
} from './sessionPolicy';

/**
 * How long a Claude worker may print nothing before it counts as stalled. In 40 failed parts of
 * build runs on dcnuc3 the worker never finished a turn and the part waited 15-41 minutes; the
 * longest healthy whole turn was 5.6 minutes.
 */
const quietMs = () =>
	parsePositiveIntegerEnvironmentValue(process.env.HARNESS_TASK_QUIET_MS, 360_000);

/** Restarts a countdown on each output line; only an unsupervised Claude worker is watched. */
function quietWatch(input: TaskRunInput, stalled: () => void) {
	const watched = input.provider === 'claude' && !input.supervision;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const heard = () => {
		if (!watched) return;
		clearTimeout(timer);
		timer = setTimeout(stalled, quietMs());
	};
	heard();
	return { heard, clear: () => clearTimeout(timer) };
}

/** The task's wall limit: 15 minutes, or 6 hours for a supervised orchestrator. */
const wallTimer = (input: TaskRunInput, expired: () => void) =>
	setTimeout(
		expired,
		parsePositiveIntegerEnvironmentValue(
			process.env.HARNESS_TASK_TIMEOUT_MS,
			input.supervision ? 21_600_000 : 900_000
		)
	);

export function processMonitor(
	child: TaskChild,
	input: TaskRunInput,
	meter: ProviderSessionAdapter,
	gate?: ProviderRequestGate
) {
	const threshold = input.supervision?.contextTokens ?? defaultContextTokens;
	const startedAt = Date.now();
	let exited = false;
	let stop: TaskProcessResult['stop'];
	const halt = (reason: NonNullable<TaskProcessResult['stop']>) => {
		if (!stop || reason === 'hard-limit') stop = reason;
		if (!exited) void stopTaskTree(child);
	};
	const sample = () => {
		try {
			const peak = meter.sample().peakContextTokens;
			const reason = contextStop(peak, threshold);
			if (reason === 'hard-limit') halt(reason);
			else if (gate?.blockedEstimate !== undefined || (!exited && reason === 'rotated'))
				halt('rotated');
			else if (!exited && peak === null && Date.now() - startedAt >= telemetryTimeoutMs)
				halt('meter-unavailable');
		} catch {
			halt('meter-unavailable');
		}
	};
	const abort = () => halt('interrupted');
	input.signal.addEventListener('abort', abort, { once: true });
	if (input.signal.aborted) abort();
	const quiet = quietWatch(input, () => halt('stalled'));
	const poll = setInterval(sample, contextPollMs);
	const timer = wallTimer(input, () => halt('timeout'));
	child.once('exit', () => {
		exited = true;
		killGroup(child);
	});
	return {
		sample,
		heard: quiet.heard,
		close() {
			exited = true;
			quiet.clear();
			clearInterval(poll);
			clearTimeout(timer);
			input.signal.removeEventListener('abort', abort);
			sample();
			return stop;
		}
	};
}

/**
 * Stops the child's group and what it started outside that group. Claude runs every Bash
 * command in a session of its own, so the group signal alone leaves a background command
 * running. They are found by parent while the child still lives, then signalled after it.
 */
export async function stopTaskTree(child: TaskChild): Promise<void> {
	const started = child.pid ? await processDescendants(child.pid).survivors() : [];
	killGroup(child);
	await signalProcesses(started, 'SIGKILL');
}

export function killGroup(child: TaskChild): void {
	try {
		if (child.pid) process.kill(process.platform === 'win32' ? child.pid : -child.pid, 'SIGKILL');
	} catch {
		/* The process group already stopped. */
	}
}
