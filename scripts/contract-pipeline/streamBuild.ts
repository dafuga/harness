// @harness-uid u_h2cj5iwl23
import { ModuleTaskService } from '../../src/services/agents-providers/ModuleTaskService';
import type {
	ModuleTaskInput,
	TaskFeature
} from '../../src/repositories/agents-providers/ModuleTaskRepository.types';
import { compactPool } from './compactPool';
import { appendEvent } from './pipelineArtifacts';
import type { CompactBuildOptions, StreamingBuild } from './pipeline.types';

export function streamBuild(
	options: CompactBuildOptions,
	feature: TaskFeature,
	revision: string
): StreamingBuild {
	const service = new ModuleTaskService(options.root);
	const launch = compactPool(options);
	let admissions = Promise.resolve();
	const outcomes: Promise<string>[] = [];
	let batch: ModuleTaskInput[] = [];
	let scheduled: ReturnType<typeof setTimeout> | undefined;
	let problem: unknown;
	let registered = false;

	function flush() {
		scheduled = undefined;
		const inputs = batch;
		batch = [];
		if (!inputs.length) return;
		admissions = admissions
			.then(async () => {
				if (problem || options.signal.aborted) return;
				const start = Date.now();
				if (!registered) {
					await service.feature(feature);
					registered = true;
				}
				const { tasks } = await service.addBatch(inputs, revision);
				appendEvent(options.out, {
					event: 'build-admission',
					atMs: Date.now(),
					durationMs: Date.now() - start,
					tasks: tasks.length
				});
				for (const task of tasks) {
					outcomes.push(
						launch(task).catch((error: unknown) => {
							appendEvent(options.out, {
								event: 'build-result',
								unit: task.module.id,
								status: 'dispatch-error',
								message: error instanceof Error ? error.message : 'Dispatch failed.'
							});
							return 'dispatch-error';
						})
					);
				}
			})
			.catch((error: unknown) => {
				problem = error;
			});
	}

	return {
		locked(task: ModuleTaskInput) {
			batch.push(task);
			scheduled ??= setTimeout(flush, 200);
		},
		async finish() {
			clearTimeout(scheduled);
			flush();
			await admissions;
			const results = await Promise.all(outcomes).finally(() => launch.close());
			const reviewed = results.filter((result) => result === 'review').length;
			appendEvent(options.out, { event: 'build-finished', tasks: results.length, reviewed });
			if (problem) throw problem;
			options.signal.throwIfAborted();
			if (reviewed !== results.length)
				throw new Error(`${reviewed}/${results.length} streamed tasks reached review.`);
		}
	};
}
