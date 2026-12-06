// @harness-uid u_b4uzqkb2i6
import { moduleTaskCheckLabel } from '../../../core/execution-runtimes/resourceTypes';
import { ResourceQueueService } from '../../execution-runtimes/ResourceQueueService';
import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import { BoundedCommandFailure } from '../../../adapters/execution-runtimes/bounded-command-adapter/commandFailure';
import type { ModuleTask } from '../../../repositories/agents-providers/ModuleTaskRepository.types';
import { redactSecrets } from '../../../utils/agents-providers/redactSecrets';

const logTailLength = 6000;

/** Run the committed argv against the worktree, using the host's bounded process runner. */
export async function runTaskCheck(
	check: NonNullable<ModuleTask['check']>,
	cwd: string,
	signal: AbortSignal
) {
	const startedAt = performance.now();
	try {
		const { code, stdout, stderr } = await checkOnHost(check, cwd, signal);
		return {
			receipt: {
				status: code === 0 ? ('passed' as const) : ('failed' as const),
				exitCode: code,
				durationMs: Math.round(performance.now() - startedAt)
			},
			output: code === 0 ? '' : checkOutputTail(stdout, stderr)
		};
	} catch (error) {
		const failure = error instanceof BoundedCommandFailure ? error : undefined;
		return {
			receipt: {
				status: checkFailureStatus(signal, failure),
				exitCode: null,
				durationMs: Math.round(performance.now() - startedAt)
			},
			output: failure ? checkOutputTail(failure.stdout, failure.stderr) : ''
		};
	}
}

async function checkOnHost(
	check: NonNullable<ModuleTask['check']>,
	cwd: string,
	signal: AbortSignal
) {
	const env = {
		HARNESS_RESOURCES_HOME: process.env.HARNESS_RESOURCES_HOME,
		HARNESS_RESOURCE_LEASE: process.env.HARNESS_RESOURCE_LEASE,
		MAKEFLAGS: '-j1',
		CMAKE_BUILD_PARALLEL_LEVEL: '1'
	};
	const queue = new ResourceQueueService({ env });
	const [program, ...args] = check.argv;
	try {
		return await queue.run(
			{ label: moduleTaskCheckLabel, priority: 'coding', cpus: 1, memoryMiB: 2048 },
			(context) =>
				new BoundedCommandAdapter().run(program, args, {
					cwd,
					signal,
					timeoutMs: check.timeoutMs ?? 180_000,
					maxBuffer: 1024 * 1024,
					env: context.env,
					onSpawn: ({ pid }) => {
						if (pid) context.track(pid);
					}
				}),
			{ signal }
		);
	} finally {
		queue.close();
	}
}

function checkFailureStatus(signal: AbortSignal, failure: BoundedCommandFailure | undefined) {
	if (signal.aborted) return 'cancelled' as const;
	return failure?.message.startsWith('Command timed out after ')
		? ('timeout' as const)
		: ('command-error' as const);
}

function checkOutputTail(stdout: Buffer, stderr: string): string {
	const clean = redactSecrets(stdout.toString('utf8') + '\n' + stderr);
	// Tests can write terminal control codes. Keep tabs and newlines for diagnostics.
	return (
		clean
			// eslint-disable-next-line no-control-regex
			.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '')
			.trim()
			.slice(-logTailLength)
	);
}
