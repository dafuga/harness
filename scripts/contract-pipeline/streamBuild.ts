// @harness-uid u_h2cj5iwl23
import { ModuleTaskService } from '../../src/services/agents-providers/ModuleTaskService';
import type {
	ModuleTaskInput,
	TaskFeature
} from '../../src/repositories/agents-providers/ModuleTaskRepository.types';
import { ContractAssertionFailure, generatedContractTest } from './contractAssertionCases';
import { failureReason, haikuFailure, sonnetBuildFallback } from './sonnetBuildFallback';
import { compactPool } from './compactPool';
import { appendEvent } from './pipelineArtifacts';
import type { CompactBuildOptions, ContractCheckReview, StreamingBuild } from './pipeline.types';

export function streamBuild(
	options: CompactBuildOptions,
	feature: TaskFeature,
	revision: string
): StreamingBuild {
	const service = new ModuleTaskService(options.root);
	const launch = compactPool(options);
	const sonnet = options.fallbackSonnet
		? sonnetBuildFallback(options, service, revision)
		: undefined;
	let admissions = Promise.resolve();
	const outcomes: Promise<string>[] = [];
	const reviews = new Map<string, ContractCheckReview>();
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
				for (const [index, task] of tasks.entries()) {
					const input = inputs.find(({ id }) => id === task.id) ?? inputs[index];
					const shouldFallback = sonnet && generatedContractTest(task.verificationFiles);
					const initial = launch(task);
					if (shouldFallback) {
						outcomes.push(
							initial
								.then(
									async (status) =>
										status === 'failed'
											? sonnet.run(
													task,
													input,
													await failureReason(service, task.id, status),
													reviews.get(task.id)
												)
											: status,
									(error: unknown) =>
										sonnet.run(task, input, haikuFailure(error), reviews.get(task.id))
								)
								.catch((error: unknown) => {
									appendEvent(options.out, {
										event: 'sonnet-fallback-error',
										unit: task.module.id,
										message: haikuFailure(error)
									});
									return 'failed';
								})
						);
						continue;
					}
					outcomes.push(
						initial
							.catch(async (error: unknown) => {
								if (error instanceof ContractAssertionFailure) {
									appendEvent(options.out, {
										event: 'contract-assertion-rejected',
										unit: task.module.id,
										reason: error.message
									});
									const revised = await reviews.get(task.id)?.(error.message);
									if (!revised) return 'failed';
									const { tasks: corrections } = await service.addBatch([revised], revision);
									appendEvent(options.out, {
										event: 'contract-fix-admitted',
										unit: task.module.id,
										task: revised.id
									});
									try {
										return await launch(corrections[0]);
									} catch (retry) {
										if (retry instanceof ContractAssertionFailure) return 'failed';
										throw retry;
									}
								}
								appendEvent(options.out, {
									event: 'build-result',
									unit: task.module.id,
									status: 'dispatch-error',
									message: error instanceof Error ? error.message : 'Dispatch failed.'
								});
								return 'dispatch-error';
							})
							.catch((error: unknown) => {
								appendEvent(options.out, {
									event: 'contract-fix-error',
									unit: task.module.id,
									message: error instanceof Error ? error.message : 'Contract fix failed.'
								});
								return 'failed';
							})
					);
				}
			})
			.catch((error: unknown) => {
				problem = error;
			});
	}

	return {
		locked(task: ModuleTaskInput, review?: ContractCheckReview) {
			if (review) reviews.set(task.id, review);
			batch.push(task);
			scheduled ??= setTimeout(flush, 200);
		},
		async finish() {
			clearTimeout(scheduled);
			flush();
			await admissions;
			const results = await Promise.all(outcomes).finally(async () => {
				await launch.close();
				await sonnet?.close();
			});
			const reviewed = results.filter((result) => result === 'review').length;
			appendEvent(options.out, { event: 'build-finished', tasks: results.length, reviewed });
			if (problem) throw problem;
			options.signal.throwIfAborted();
			if (reviewed !== results.length)
				throw new Error(`${reviewed}/${results.length} streamed tasks reached review.`);
		}
	};
}
