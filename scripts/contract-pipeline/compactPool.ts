// @harness-uid u_h2cj5iwl23
import {
	TaskQueueContentionError,
	type ModuleTask
} from '../../src/repositories/agents-providers/ModuleTaskRepository.types';
import { ModuleCompletionWorkspacePool } from '../../src/services/agents-providers/completion-hooks/ModuleCompletionWorkspacePool';
import { ModuleTaskAnalyticsService } from '../../src/services/agents-providers/ModuleTaskAnalyticsService';
import { ModuleTaskService } from '../../src/services/agents-providers/ModuleTaskService';
import { ModuleTaskWorkerService } from '../../src/services/agents-providers/ModuleTaskWorkerService';
import {
	ContractAssertionFailure,
	generatedContractTest,
	unchangedAssertionFailure
} from './contractAssertionCases';
import { appendEvent } from './pipelineArtifacts';
import { compactTask } from './compactTask';
import { pipelinePool } from './pipelinePool';
import type { CompactBuildOptions, CompactPool } from './pipeline.types';

export function compactPool(options: CompactBuildOptions, sonnet = false): CompactPool {
	const width = Math.min(options.parallel, sonnet && options.fastReplay ? 16 : 10);
	const workers = pipelinePool(width);
	const claims = pipelinePool(Math.min(width, options.fallbackSonnet ? 6 : 4));
	const queue = new ModuleTaskService(options.root);
	const workspaces = new ModuleCompletionWorkspacePool();
	let serial = 0;
	const launch = (task: ModuleTask, diagnostic?: string) => {
		if (!serial)
			appendEvent(options.out, {
				event: 'build-pool',
				model: sonnet ? 'sonnet' : 'haiku',
				requested: options.parallel,
				activeLimit: width
			});
		const worker = (sonnet ? 'compact-sonnet-' : 'compact-') + ++serial;
		return workers(
			() =>
				buildWithRetry(task, worker, options, { claims, queue, workspaces, sonnet, diagnostic }),
			false
		);
	};
	return Object.assign(launch, {
		async close() {
			const cleared = performance.now();
			await workspaces.close();
			const cleanupMs = Math.round(performance.now() - cleared);
			if (!serial) return;
			const analytics = performance.now();
			const analyticsEvents = await new ModuleTaskAnalyticsService().sync(options.root);
			appendEvent(options.out, {
				event: 'build-batch-finalized',
				cleanupMs,
				analyticsEvents,
				analyticsMs: Math.round(performance.now() - analytics)
			});
		}
	});
}

async function buildWithRetry(
	task: ModuleTask,
	worker: string,
	options: CompactBuildOptions,
	{
		claims,
		queue,
		workspaces,
		sonnet,
		diagnostic
	}: {
		claims: ReturnType<typeof pipelinePool>;
		queue: ModuleTaskService;
		sonnet: boolean;
		diagnostic?: string;
		workspaces: ModuleCompletionWorkspacePool;
	}
): Promise<string> {
	for (let attempt = 1; attempt <= 2; attempt++) {
		options.signal.throwIfAborted();
		const signal = AbortSignal.any([
			options.signal,
			AbortSignal.timeout(attemptDeadline(options, sonnet))
		]);
		const started = Date.now();
		appendEvent(options.out, {
			event: 'build-attempt-start',
			model: task.model,
			unit: task.module.id,
			attempt,
			atMs: started
		});
		const result = await startClaim(task, worker, {
			options,
			claims,
			workspaces,
			signal,
			diagnostic
		});
		appendEvent(options.out, {
			event: 'build-result',
			model: task.model,
			unit: task.module.id,
			attempt,
			status: result.status,
			atMs: Date.now(),
			durationMs: Date.now() - started
		});
		if (
			result.status === 'failed' &&
			'result' in result &&
			result.result.error?.startsWith(unchangedAssertionFailure)
		)
			throw new ContractAssertionFailure(
				result.result.error.slice(unchangedAssertionFailure.length)
			);
		if (
			result.status !== 'failed' ||
			sonnet ||
			options.fastReplay ||
			attempt === 2 ||
			options.signal.aborted
		)
			return result.status;
		if (
			generatedContractTest(task.verificationFiles) &&
			process.env.HARNESS_RUN_D_EVIDENCE === '1'
		) {
			const reason = 'result' in result ? (result.result.error ?? '') : '';
			if (
				(!options.fallbackSonnet ||
					('result' in result && (result.result.checkRounds?.length ?? 0) > 0)) &&
				!/provider limit|process exited|resource temporarily|spawn|timed out/i.test(reason)
			)
				return result.status;
		}
		if ('result' in result && result.result.error?.includes('provider limit'))
			await Bun.sleep(12_000 + Math.random() * 12_000);
		await queue.retry(task.id, true);
	}
	throw new Error('Compact build exhausted its retry.');
}

/** A step build is many short calls with a check after each, so its attempt is bounded as a whole. */
function attemptDeadline(options: CompactBuildOptions, sonnet: boolean): number {
	if (!sonnet && process.env.HARNESS_STEP_BUILD === '1')
		return Number(process.env.HARNESS_STEP_ATTEMPT_MS ?? 300_000);
	if (options.fastReplay) return sonnet ? 80_000 : 33_000;
	return options.fallbackSonnet ? (sonnet ? 150_000 : 105_000) : 225_000;
}

async function startClaim(
	task: ModuleTask,
	id: string,
	{
		options,
		claims,
		signal,
		workspaces,
		sonnet,
		diagnostic
	}: {
		options: CompactBuildOptions;
		claims: ReturnType<typeof pipelinePool>;
		signal: AbortSignal;
		workspaces: ModuleCompletionWorkspacePool;
		diagnostic?: string;
	}
) {
	let result: ReturnType<ModuleTaskWorkerService['once']> | undefined;
	await claims(async () => {
		signal.throwIfAborted();
		let release!: () => void;
		const claimed = new Promise<void>((resolve) => (release = resolve));
		const sonnet = task.model === 'claude-sonnet-5-5';
		const model = compactTask(task, options.out, sonnet ? 0.85 : 0.4, diagnostic);
		let failedChecks = 0;
		const worker = new ModuleTaskWorkerService(
			options.root,
			{
				run: (input) => {
					release();
					return model.run(input);
				}
			},
			options.item,
			{
				allowTaskChecks: true,
				freshHaikuCheckRepair: true,
				freshSonnetCheckRepair: sonnet,
				contractCheckFailure: generatedContractTest(task.verificationFiles)
					? (output) => {
							const mismatch = output
								.split('\n')
								.find((line) => line.startsWith(unchangedAssertionFailure));
							if (mismatch) return mismatch;
							if (
								(options.fallbackSonnet || process.env.HARNESS_RUN_D_EVIDENCE === '1') &&
								++failedChecks >= 2
							)
								return (
									'Declared contract check failed after one ' +
									(sonnet ? 'Sonnet' : 'Haiku') +
									' repair: ' +
									output.trim().slice(-900)
								);
						}
					: undefined,
				taskId: task.id,
				completionWorkspaces: workspaces,
				deferAnalytics: true,
				reuseDeclaredCoverage: true
			}
		);
		result = runOnce(worker, id, task.module.id, signal);
		void result.then(release, release);
		await claimed;
	}, false);
	return result!;
}

async function runOnce(
	worker: ModuleTaskWorkerService,
	id: string,
	unit: string,
	signal: AbortSignal
) {
	for (let attempt = 0; ; attempt++) {
		signal.throwIfAborted();
		try {
			return await worker.once(id, [unit], signal);
		} catch (error) {
			if (!(error instanceof TaskQueueContentionError) || attempt >= 3) throw error;
			await Bun.sleep((attempt + 1) * 200);
		}
	}
}
