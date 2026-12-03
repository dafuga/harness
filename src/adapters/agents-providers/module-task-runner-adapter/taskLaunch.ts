// @harness-uid u_rw64iex44n
import { setTimeout as delay } from 'node:timers/promises';
import { ExpectedCliError } from '../../../core/errors';
import type {
	ResourceContext,
	ResourceRequest
} from '../../../core/execution-runtimes/resourceTypes';
import type { TaskRunInput } from '../../../repositories/agents-providers/ModuleTaskRepository.types';
import { ModuleTaskRunError } from './ModuleTaskRunError';
import type { TaskLaunchLimits } from './taskLaunch.types';

/**
 * How long one launch may wait for CPU and memory admission. In build 71xe2nv4d7's Refresh page
 * the worker turns that ran were admitted 1 to 4 s after their claim; six waited 6 to 17 min and
 * were never started. 120 s is also when a started worker without telemetry is stopped.
 */
export const defaultStartWaitMs = 120_000;
export const defaultStartBackoffMs = 15_000;
/** One launch and two relaunches: with the defaults a turn waits 6.75 min at most. */
const launchLimit = 3;

/**
 * Admits one worker turn and says what happens while it waits. A launch the queue does not admit
 * within its start wait is given up and requested again; after the last one the turn fails as
 * never started, so a waiting launch never reads as a worker at work.
 */
export async function admitTaskLaunch<T>(
	input: TaskRunInput,
	request: Partial<ResourceRequest>,
	action: (resources: ResourceContext) => Promise<T>,
	limits: TaskLaunchLimits
): Promise<T> {
	const { admit, startWaitMs, backoffMs } = limits;
	const began = Date.now();
	const tell = (state: 'waiting' | 'started' | 'stalled', launch: number, reason?: string) =>
		input.onLaunch?.({ state, launch, waitedMs: Date.now() - began, ...(reason && { reason }) });
	for (let launch = 1; ; launch++) {
		let started = false;
		tell('waiting', launch);
		try {
			return await admit(
				request,
				(resources) => {
					started = true;
					tell('started', launch);
					return action(resources);
				},
				process.env,
				{
					signal: input.signal,
					waitTimeoutMs: startWaitMs,
					onWaiting: (reason) => tell('waiting', launch, reason)
				}
			);
		} catch (error) {
			// Only a wait the queue itself gave up is a stalled start: a stopped turn keeps its cause.
			if (started || input.signal.aborted || !(error instanceof ExpectedCliError)) throw error;
			tell('stalled', launch, error.message);
			if (launch === launchLimit) throw neverStarted(Date.now() - began, error.message);
			await delay(backoffMs * launch, undefined, { signal: input.signal });
		}
	}
}

function neverStarted(waitedMs: number, reason: string) {
	const seconds = Math.round(waitedMs / 1000);
	return Object.assign(
		new ModuleTaskRunError(
			`Worker never started: ${launchLimit} launches waited ${seconds} s for admission (${reason})`
		),
		{ neverStarted: true }
	);
}
