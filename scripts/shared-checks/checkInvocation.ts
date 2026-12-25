// @harness-uid u_sbz3zzk4fx
import { randomUUID } from 'node:crypto';
import { existsSync, unlinkSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { ExpectedCliError } from '../../src/core/errors';
import type { ResourceContext } from '../../src/core/execution-runtimes/resourceTypes';
import { runIsolated } from '../../src/utils/reports-media/run-isolated/runIsolated';
import type { CheckAttempt, CheckSnapshot } from './checkExecution.types';
import { assignBrowserTestPorts } from './checkPorts';
import { runUnitAcrossHosts } from './checkPrimaryDispatch';
import { closeCheckScratch, openCheckScratch } from './checkScratchEnv';
import {
	backgroundArguments,
	checkEnvironment,
	checkTypeConfig,
	isSvelteKitTypeConfig
} from './checkScheduling';
import { trackCheckStep } from './checkStall';
import {
	canRetryCheckTimeout,
	classifyCheckTimeout,
	scaledCheckTimeout,
	withTimeoutReporter
} from './checkTimeouts';
import {
	isPlaywrightBatchCheck,
	isRootUnitCheck,
	isVitestBatchCheck,
	unitWorkerArguments
} from './checkUnitWorkers';
import { preferredUnitWorkers } from '../../output/built-factories/TestFactory/steps/prepare-env/electron-guard/worker-gate';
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

function limitedSuite(check: SharedCheck) {
	return check.id === 'test:package' || check.id === 'check:hub';
}

// The package script's second Vitest invocation keeps --no-file-parallelism.
function usesVitestConfig(check: SharedCheck) {
	return isRootUnitCheck(check) || check.id === 'test:e2e' || limitedSuite(check);
}

export async function runCheckAttempt(
	snapshot: CheckSnapshot,
	check: SharedCheck,
	serial = false
): Promise<CheckAttempt> {
	const { resources, env, signal } = snapshot;
	const usesWorkers =
		!serial &&
		(usesVitestConfig(check) || isVitestBatchCheck(check) || isPlaywrightBatchCheck(check));
	const cap = limitedSuite(check) ? 4 : undefined;
	const preferred = usesWorkers ? await preferredUnitWorkers(resources, env, cap) : 1;
	let started = false;
	const reserve = (workers: number, waitTimeoutMs?: number) =>
		resources.run(
			{
				label: 'Shared Harness checks',
				priority: 'agent-test',
				cpus: check.e2eContainer?.cpus ?? workers,
				memoryMiB: check.e2eContainer?.memoryMiB ?? 2048 * workers
			},
			async (context) => {
				started = true;
				await snapshot.beforeStart();
				return await trackCheckStep(() => {
					const local = (shard: SharedCheck) => invokeCheck(snapshot, context, shard, workers);
					return serial ? local(check) : runUnitAcrossHosts(snapshot, check, local);
				});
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
	const args = config ? typeCheckArguments(cwd, config) : unitWorkerArguments(check, workers);
	const env = checkEnvironment(context.env);
	const scratch = openCheckScratch(env);
	if (usesVitestConfig(check)) env.HARNESS_RESOURCE_UNIT_WORKERS = String(workers);
	if (check.browser && !check.e2eContainer) await assignBrowserTestPorts(env);
	const timedArgs = withTimeoutReporter(args);
	const log = join(snapshot.queue.home, 'logs', `${randomUUID()}.log`);
	const report = timedArgs !== args ? `${log}.timeout` : undefined;
	env.HARNESS_RESOURCE_CHECK_TIMEOUT_RESULT = report;
	const commandArgs = displayArguments(timedArgs, check.browser && !check.e2eContainer, env);
	try {
		const result = await runIsolated({
			command: '/usr/bin/nice',
			args: backgroundArguments(commandArgs, Boolean(snapshot.candidate.share)),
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
		closeCheckScratch(scratch);
	}
}

export function typeCheckArguments(cwd: string, config: string): string[] {
	// SvelteKit packages expose named `<script module>` exports that plain `tsc` cannot resolve.
	return isSvelteKitTypeConfig(cwd)
		? ['bun', 'x', '--no-install', 'svelte-check', '--tsconfig', config]
		: ['bun', 'x', '--no-install', 'tsc', '--noEmit', '-p', config];
}

function displayArguments(
	args: string[],
	browser: boolean | undefined,
	env: Record<string, string | undefined>
): string[] {
	if (!browser || process.platform !== 'linux' || env.DISPLAY) return args;
	const runner = findExecutable('headless-run', env);
	if (runner) return [runner, '--', ...args];
	const xvfbRun = findExecutable('xvfb-run', env);
	if (!xvfbRun) return args;
	return [xvfbRun, '-a', '-s', '-screen 0 1920x1080x24', '--', ...args];
}

function findExecutable(name: string, env: Record<string, string | undefined>): string | undefined {
	for (const dir of (env.PATH ?? '/usr/bin:/bin').split(':')) {
		if (!dir) continue;
		const candidate = join(dir, name);
		if (existsSync(candidate)) return candidate;
	}
	return undefined;
}
