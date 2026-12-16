// @harness-uid u_sbz3zzk4fx
import { randomUUID } from 'node:crypto';
import { existsSync, unlinkSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { ExpectedCliError } from '../../src/core/errors';
import type { ResourceContext } from '../../src/core/execution-runtimes/resourceTypes';
import { runIsolated } from '../../src/utils/reports-media/run-isolated/runIsolated';
import type { CheckSnapshot } from './checkExecution.types';
import { assignBrowserTestPorts } from './checkPorts';
import { runUnitAcrossHosts } from './checkPrimaryDispatch';
import { backgroundArguments, checkEnvironment, checkTypeConfig } from './checkScheduling';
import { trackCheckStep } from './checkStall';
import {
	isPlaywrightBatchCheck,
	isRootUnitCheck,
	isVitestBatchCheck,
	preferredUnitWorkers,
	unitWorkerArguments
} from './checkUnitWorkers';
import type { SharedCheck } from './sharedCheck.types';

export async function runCheck(snapshot: CheckSnapshot, check: SharedCheck) {
	const { resources, env, signal } = snapshot;
	const usesWorkers =
		isRootUnitCheck(check) ||
		isVitestBatchCheck(check) ||
		isPlaywrightBatchCheck(check) ||
		check.id === 'test:e2e';
	const cap = check.browser ? 2 : 4;
	const preferred = usesWorkers ? await preferredUnitWorkers(resources, env, cap) : 1;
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
				return await trackCheckStep(() =>
					runUnitAcrossHosts(snapshot, check, (shard) =>
						invokeCheck(snapshot, context, shard, workers)
					)
				);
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
	if (isRootUnitCheck(check) || check.id === 'test:e2e')
		env.HARNESS_RESOURCE_UNIT_WORKERS = String(workers);
	if (check.browser) await assignBrowserTestPorts(env);
	const commandArgs = displayArguments(args, check.browser, env);
	try {
		return await runIsolated({
			command: '/usr/bin/nice',
			args: backgroundArguments(commandArgs),
			cwd,
			env,
			signal: snapshot.signal,
			onSpawn: context.track,
			timeoutMs: check.timeoutMs ?? 600_000,
			log: join(snapshot.queue.home, 'logs', `${randomUUID()}.log`),
			maxLogBytes: 2 * 1024 * 1024
		});
	} finally {
		if (config) unlinkSync(config);
	}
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
