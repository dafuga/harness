// @harness-uid u_rw64iex44n

import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type {
	TaskPlatform,
	TaskRunInput
} from '../../../repositories/agents-providers/ModuleTaskRepository.types';
import type { TaskProcessResult } from '../ModuleTaskRunnerAdapter.types';
import type { TaskReservation } from './taskProcess.types';
import { ProviderSessionAdapter } from '../ProviderSessionAdapter';
import {
	ManagedProviderDockerAdapter,
	managedProviderDockerResources
} from '../ManagedProviderDockerAdapter';
import { resourceWork } from '../../../utils/execution-runtimes/resourceWork';
import { modelCallLabel } from '../../../core/execution-runtimes/resourceTypes';
import type { ResourceContext } from '../../../core/execution-runtimes/resourceTypes';
import { ProviderRequestGate } from './ProviderRequestGate';
import { guardedProviderCommand } from './provider-request-gate/providerDestination';
import { ModuleTaskRunError } from './ModuleTaskRunError';
import { collectTaskProcess } from './collectTaskProcess';
import { hardContextTokens, providerCompactionTokens } from './sessionPolicy';
import { paidCallRefusal } from '../../../utils/agents-providers/buildMockSwitch';
import { applyClaudeAuthEnvironment, resolveClaudeExecutable } from './claudeLaunchAuth';

/**
 * Keep native subscription auth on this host. The Docker pilot runs offline. `admitted` is given
 * the input once the work holds its resource reservation and returns what runs: a caller starts
 * a run limit there, so the wait for a reservation is not counted against it. `reserve` is what a
 * task other than a worker with tools asks the queue for; the environment still sets either.
 */
export async function taskProcess(
	command: string[],
	input: TaskRunInput,
	admitted: (queued: TaskRunInput) => TaskRunInput = (queued) => queued,
	reserve: TaskReservation = {}
): Promise<TaskProcessResult> {
	const refused = paidCallRefusal(command, process.env);
	if (refused) throw new ModuleTaskRunError(refused);
	const image = dockerTaskImage(
		input.platform,
		process.platform,
		process.env.HARNESS_TASK_DOCKER_IMAGE
	);
	return resourceWork(
		{
			priority: reserve.priority ?? 'coding',
			label: modelCallLabel,
			cpus: parsePositiveNumberEnvironmentValue(
				process.env.HARNESS_TASK_CPUS,
				image ? managedProviderDockerResources.cpus : (reserve.cpus ?? 1)
			),
			memoryMiB: parsePositiveIntegerEnvironmentValue(
				process.env.HARNESS_TASK_MEMORY_MIB,
				image ? managedProviderDockerResources.memoryMiB : (reserve.memoryMiB ?? 2048)
			)
		},
		(resources) => {
			const run = admitted(input);
			return image
				? runDockerTaskProcess(command, run, resources, image)
				: runNativeTaskProcess(command, run, resources);
		},
		process.env,
		{ signal: input.signal, waitTimeoutMs: input.waitTimeoutMs, onWaiting: input.onWaiting }
	);
}

export function dockerTaskImage(
	platform: TaskPlatform | undefined,
	host: typeof process.platform,
	image?: string
): string | undefined {
	if (platform === 'macos' && host !== 'darwin')
		throw new ModuleTaskRunError('This task requires native macOS.');
	if (platform !== 'linux') return undefined;
	if (host !== 'linux' && host !== 'darwin')
		throw new ModuleTaskRunError('The Linux Docker pilot requires a Linux or macOS host.');
	if (!image || !/^sha256:[a-f0-9]{64}$/.test(image))
		throw new ModuleTaskRunError(
			'Set HARNESS_TASK_DOCKER_IMAGE to the full ID of an approved local Linux fixture image.'
		);
	return image;
}

function runDockerTaskProcess(
	command: string[],
	input: TaskRunInput,
	resources: ResourceContext,
	image: string
) {
	const meter = new ProviderSessionAdapter(input.provider, undefined);
	return new ManagedProviderDockerAdapter().run(
		command,
		{ cwd: input.cwd, signal: input.signal, image },
		(child) => {
			if (child.pid) resources.track(child.pid);
			return collectTaskProcess(child, input, meter);
		}
	);
}

async function runNativeTaskProcess(
	command: string[],
	input: TaskRunInput,
	resources: ResourceContext
) {
	input.signal.throwIfAborted();
	const env = taskEnvironment(resources);
	if (input.supervision) env.HARNESS_ORCHESTRATION_TRACKER = input.supervision.tracker;
	const meter = new ProviderSessionAdapter(input.provider, join(env.HOME ?? homedir(), '.codex'));
	const gate = new ProviderRequestGate(input.provider, () => meter.sample().peakContextTokens);
	try {
		if (input.provider === 'claude') {
			applyClaudeAuthEnvironment(process.env, env);
			env.ANTHROPIC_BASE_URL = gate.origin;
		}
		const guarded = guardedProviderCommand(command, input.provider, gate.origin);
		const resolved =
			input.provider === 'claude' && guarded.length > 0
				? [resolveClaudeExecutable(guarded[0], env), ...guarded.slice(1)]
				: guarded;
		const argv = input.provider === 'gemini' ? [...resolved, '--print', input.prompt] : resolved;
		const child = spawn(argv[0], argv.slice(1), {
			cwd: input.cwd,
			env,
			stdio: 'pipe',
			detached: process.platform !== 'win32'
		});
		if (child.pid) resources.track(child.pid);
		return await collectTaskProcess(child, input, meter, { gate });
	} finally {
		await gate.close();
	}
}

export function parsePositiveIntegerEnvironmentValue(
	value: string | undefined,
	fallback: number
): number {
	if (value === undefined || !/^\d+$/.test(value)) return fallback;
	const parsed = Number(value);
	return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}
export function parsePositiveNumberEnvironmentValue(
	value: string | undefined,
	fallback: number
): number {
	if (value === undefined) return fallback;
	const parsed = Number(value);
	return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}
function taskEnvironment(resources: ResourceContext): Record<string, string | undefined> {
	const env: Record<string, string | undefined> = {};
	for (const key of [
		'PATH',
		'HOME',
		'USER',
		'LOGNAME',
		'SHELL',
		'TMPDIR',
		'TEMP',
		'LANG',
		'TZ',
		'TERM',
		'SYSTEMROOT'
	])
		env[key] = process.env[key];
	for (const key of [
		'HARNESS_RESOURCE_LEASE',
		'HARNESS_RESOURCES_HOME',
		'HARNESS_RESOURCE_CPUS',
		'HARNESS_RESOURCE_MEMORY_MIB',
		'HARNESS_RESOURCE_PRIORITY'
	])
		env[key] = resources.env[key];
	env.CLAUDE_CODE_AUTO_COMPACT_WINDOW = String(hardContextTokens);
	env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE = String(
		Math.floor((100 * providerCompactionTokens) / hardContextTokens)
	);
	return env;
}
