// @harness-uid u_sbz3zzk4fx
import { randomUUID } from 'node:crypto';
import { unlinkSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { ExpectedCliError } from '../../src/core/errors';
import type { ResourceContext } from '../../src/core/execution-runtimes/resourceTypes';
import { runIsolated } from '../../src/utils/reports-media/run-isolated/runIsolated';
import type { CheckAttempt, CheckSnapshot } from './checkExecution.types';
import { runUnitAcrossHosts } from './checkPrimaryDispatch';
import { backgroundArguments, checkEnvironment, checkTypeConfig } from './checkScheduling';
import {
	canRetryCheckTimeout,
	classifyCheckTimeout,
	scaledCheckTimeout,
	withTimeoutReporter
} from './checkTimeouts';
import { isRootUnitCheck, preferredUnitWorkers, unitWorkerArguments } from './checkUnitWorkers';
import type { SharedCheck } from './sharedCheck.types';

export async function runCheck(snapshot: CheckSnapshot, check: SharedCheck): Promise<CheckAttempt> {
	return await retryCheckTimeout(snapshot.signal, (serial) =>
		runCheckAttempt(snapshot, check, serial)
	);
}

export async function retryCheckTimeout(
	signal: AbortSignal,
	attempt: (serial: boolean) => Promise<CheckAttempt>
): Promise<CheckAttempt> {
	const first = await attempt(false);
	if (!canRetryCheckTimeout(first)) return first;
	signal.throwIfAborted();
	const retry = await attempt(true);
	return {
		...retry,
		durationMs: first.durationMs + retry.durationMs,
		timeoutRetry: { log: first.log.path, durationMs: first.durationMs }
	};
}

export async function runCheckAttempt(
	snapshot: CheckSnapshot,
	check: SharedCheck,
	serial = false
): Promise<CheckAttempt> {
	const { resources, env, signal } = snapshot;
	const preferred =
		!serial && isRootUnitCheck(check) ? await preferredUnitWorkers(resources, env) : 1;
	let started = false;
	const reserve = (workers: number, waitTimeoutMs?: number) =>
		resources.run(
			{
				label: 'Shared Harness checks',
				priority: 'agent-test',
				cpus: workers,
				memoryMiB: 2048 * workers
			},
			async (context) => {
				started = true;
				await snapshot.beforeStart();
				const local = (shard: SharedCheck) => invokeCheck(snapshot, context, shard, workers);
				return serial ? await local(check) : await runUnitAcrossHosts(snapshot, check, local);
			},
			{ signal, env, waitTimeoutMs }
		);
	try {
		return await reserve(preferred, preferred > 1 ? 3_000 : snapshot.waitTimeoutMs);
	} catch (error) {
		signal.throwIfAborted();
		if (started || preferred === 1) throw error;
		return await reserve(1, snapshot.waitTimeoutMs);
	}
}

export async function invokeCheck(
	snapshot: CheckSnapshot,
	context: ResourceContext,
	check: SharedCheck,
	workers: number
) {
	const cwd = resolve(snapshot.directory, check.cwd ?? '.');
	const rel = relative(snapshot.directory, cwd);
	if (rel === '..' || rel.startsWith('../'))
		throw new ExpectedCliError('Check working directory escapes its snapshot.');
	const config =
		check.command[0] === 'tsc-files'
			? checkTypeConfig(snapshot.directory, cwd, check.command.slice(1))
			: undefined;
	const args = config
		? ['bun', 'x', '--no-install', 'tsc', '--noEmit', '-p', config]
		: unitWorkerArguments(check, workers);
	const env = checkEnvironment(context.env);
	if (isRootUnitCheck(check)) env.HARNESS_RESOURCE_UNIT_WORKERS = String(workers);
	const timedArgs = withTimeoutReporter(args);
	const log = join(snapshot.queue.home, 'logs', `${randomUUID()}.log`);
	const report = timedArgs !== args ? `${log}.timeout` : undefined;
	env.HARNESS_RESOURCE_CHECK_TIMEOUT_RESULT = report;
	try {
		const result = await runIsolated({
			command: '/usr/bin/nice',
			args: backgroundArguments(timedArgs),
			cwd,
			env,
			signal: snapshot.signal,
			onSpawn: context.track,
			timeoutMs: scaledCheckTimeout(check.timeoutMs ?? 600_000),
			log,
			maxLogBytes: 2 * 1024 * 1024
		});
		return classifyCheckTimeout(result, report);
	} finally {
		if (config) unlinkSync(config);
	}
}
