// @harness-uid u_b4uzqkb2i6
import { WorkerOutsideModuleError } from './module-task-worker-service/taskClaim.types';
import { ExpectedCliError } from '../../core/development-tooling/errors';
import { GitAdapter } from '../../adapters/git-source-history/GitAdapter';
import { ModuleTaskRunnerAdapter } from '../../adapters/agents-providers/ModuleTaskRunnerAdapter';
import { TaskWorktreeChangedError } from '../../adapters/agents-providers/TaskWorktreeChangedError';
import { ModuleTaskAnalyticsService } from './ModuleTaskAnalyticsService';
import { dispatchTaskAttempt } from './module-task-worker-service/dispatchTaskAttempt';
import {
	taskWorkspace,
	snapshotTaskWork,
	prepareTaskWorkspace,
	taskFrameInputs
} from './module-task-worker-service/taskWorkspace';
import type {
	ModuleTask,
	TaskRunner
} from '../../repositories/agents-providers/ModuleTaskRepository.types';
import type { TaskRunInput } from '../../repositories/agents-providers/ModuleTaskRepository.types';
import { trackerHandoff } from '../../adapters/agents-providers/module-task-runner-adapter/trackerHandoff';
import { ModuleTaskRepository } from '../../repositories/agents-providers/ModuleTaskRepository';
import { ModuleTaskService } from './ModuleTaskService';
import { finishTask } from './module-task-worker-service/taskClaim';
import { preflightClaim } from './module-task-worker-service/preflightClaim';
import { taskCheckLoop } from './module-task-worker-service/taskCheckLoop';
import { QuotaFallback } from './module-task-worker-service/QuotaFallback';
import type {
	CheckedTask,
	ModuleTaskWorkerOptions,
	ProviderRejection,
	TaskDispatch
} from './module-task-worker-service/taskDispatch.types';
import { TrackerProviderPreferenceAdapter } from '../../adapters/agents-providers/TrackerProviderPreferenceAdapter';
/** Foreground workers claim atomically in a shared Git repository and preserve isolated review work. */
export class ModuleTaskWorkerService {
	private readonly repository: ModuleTaskRepository;
	constructor(
		private readonly root = process.cwd(),
		private readonly runner: TaskRunner = new ModuleTaskRunnerAdapter(),
		private readonly tracker?: string,
		private readonly options: ModuleTaskWorkerOptions = {}
	) {
		this.repository = new ModuleTaskRepository(root);
	}
	async once(
		worker: string,
		modules: string[] = [],
		signal: AbortSignal = AbortSignal.timeout(900000)
	) {
		if (!/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(worker))
			throw new ExpectedCliError('Worker must be a lowercase dotted or dashed identifier.');
		const preference = this.options.preference ?? new TrackerProviderPreferenceAdapter();
		const claudeOnlyUntil = await preference.claudeOnlyUntil();
		const { claim, blocked } = await preflightClaim(this.root, this.repository, worker, {
			modules,
			allowTaskChecks: this.options.allowTaskChecks,
			claudeOnly: claudeOnlyUntil !== undefined
		});
		if (!claim?.value)
			return blocked.length
				? { status: 'blocked' as const, problems: blocked }
				: { status: 'idle' as const };
		const quota = new QuotaFallback(this.root, preference, claudeOnlyUntil);
		return this.execute(claim.value, claim.commit!, { signal, quota });
	}
	private async execute(task: ModuleTask, commit: string, { signal, quota }: TaskDispatch) {
		const service = new ModuleTaskService(this.root);
		// The coder the worker's caller named writes this run; the queued task keeps its own model.
		const coded = { ...task, ...this.options.coder };
		const { selection, prompt } = service.prepare(coded, commit, quota.claudeOnly);
		const result = await taskWorkspace(this.root, task, selection);
		const { sourceCommit, worktree } = result;
		try {
			await new GitAdapter(this.root).run(['worktree', 'add', '--detach', worktree, sourceCommit]);
			await prepareTaskWorkspace(this.root, worktree);
			const inputs = await taskFrameInputs(this.root, task, worktree, prompt);
			const input = {
				...selection,
				cwd: worktree,
				...inputs,
				signal,
				waitTimeoutMs: this.options.waitTimeoutMs,
				onAdmitted: this.options.onAdmitted,
				onWaiting: this.options.onWaiting,
				platform: task.platform,
				onRotation: this.handoff(task, worktree)
			};
			await this.runChecked(task, input, { result, quota });
		} catch (error) {
			await failAttempt(this.root, task, result, error);
		}
		return this.finish(task, result);
	}

	private async finish(task: ModuleTask, result: Awaited<ReturnType<typeof taskWorkspace>>) {
		result.finishedAt = new Date().toISOString();
		await this.repository.update(
			(queue) => finishTask(queue, task, result),
			result.checkpointCommit
		);
		if (this.options.pruneWorktree && !result.error && result.checkpointCommit)
			await pruneTaskWorktree(this.root, result.worktree);
		await new ModuleTaskAnalyticsService().sync(this.root);
		const status = result.error ? ('failed' as const) : ('review' as const);
		return { status, task: task.id, result };
	}
	private handoff(task: ModuleTask, cwd: string): TaskRunInput['onRotation'] {
		const tracker = this.tracker;
		if (!tracker) return undefined;
		return (checkpoint, session) =>
			trackerHandoff(
				cwd,
				{
					tracker,
					checkpoint,
					role: 'module worker',
					evidence: `harness task show ${task.id}`
				},
				session
			);
	}
	private async runChecked(task: ModuleTask, input: TaskRunInput, { result, quota }: CheckedTask) {
		const completion = { runner: this.runner, signal: input.signal };
		const turn = async (next: TaskRunInput) => {
			const execution = await this.run(task, next, { result, quota });
			Object.assign(result, execution);
			return result.executions.at(-1)!;
		};
		const turns = { turn, allowed: this.options.checkRounds };
		const error = await taskCheckLoop(task, input, result, turns);
		if (error) {
			result.error = error;
			result.failureCause = 'check';
		}
		await snapshotTaskWork(this.root, task, result, error ? undefined : completion);
	}

	private async run(task: ModuleTask, input: TaskRunInput, { result, quota }: CheckedTask) {
		try {
			return await dispatchTaskAttempt(this.runner, input, result.executions);
		} catch (error) {
			const retry = !result.fallback && task.model === 'auto';
			const choice = await quota.after(error as ProviderRejection, input.provider, retry);
			if (!choice) throw error;
			input.signal.throwIfAborted();
			Object.assign(result, choice, { fallback: true });
			const session = input.session ? {} : undefined;
			return dispatchTaskAttempt(this.runner, { ...input, ...choice, session }, result.executions);
		}
	}
}

/**
 * Name the error an attempt ended in. A turn cut short, such as one stopped at its time limit,
 * still keeps the allowed files it wrote as a checkpoint, so a retry can start from them. Work
 * the queue refuses (a file outside the module, a moved source) and no work at all keep none.
 */
async function failAttempt(
	root: string,
	task: ModuleTask,
	result: NonNullable<ModuleTask['result']>,
	error: unknown
) {
	result.error = error instanceof Error ? error.message : 'Task worker failed.';
	if (result.executions.at(-1)?.status !== 'failed')
		result.failureCause =
			error instanceof TaskWorktreeChangedError || error instanceof WorkerOutsideModuleError
				? 'scope'
				: 'workspace-error';
	if (result.checkpointCommit) return;
	await snapshotTaskWork(root, task, result).catch(() => undefined);
	if (result.changedFiles.length) return;
	delete result.checkpointCommit;
	delete result.changedLines;
}

async function pruneTaskWorktree(root: string, worktree: string): Promise<void> {
	await new GitAdapter(root)
		.attempt(['worktree', 'remove', '--force', worktree])
		.catch(() => undefined);
}

export type { ModuleTaskWorkerOptions } from './module-task-worker-service/taskDispatch.types';
