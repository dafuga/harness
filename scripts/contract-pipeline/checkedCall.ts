// @harness-uid u_h2cj5iwl23
import { SonnetCallTimeout } from './modelCalls';
import type { z } from 'zod';
import type { PipelineRun, Stage, WriterEffort } from './pipeline.types';

export async function checkedCall<T>(
	request: {
		stage: Stage;
		unit: string;
		unitCount?: number;
		effort?: WriterEffort;
		prompt: string;
		schema: z.ZodType<T>;
		check: (data: T) => void;
	},
	run: PipelineRun
): Promise<T> {
	const { stage, unit, unitCount, effort, prompt, schema, check } = request;
	const first = await retryTimedModel(
		run,
		stage,
		() => run.call(stage, schema, prompt, unit, { unitCount, effort }),
		unit
	);
	try {
		check(first);
		return first;
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		run.record({ event: 'checker-rejected', stage, unit, effort, reason });
		const revised = await retryTimedModel(
			run,
			stage,
			() =>
				run.call(stage, schema, prompt + '\nCorrect this exact checker error: ' + reason, unit, {
					unitCount,
					effort
				}),
			unit
		);
		try {
			check(revised);
		} catch (second) {
			run.record({
				event: 'checker-rejected',
				stage,
				unit,
				effort,
				reason: (second as Error).message
			});
			throw second;
		}
		return revised;
	}
}

export async function completeJobs<T>(jobs: Promise<T>[]): Promise<T[]> {
	const results = await Promise.allSettled(jobs);
	return results.map((result) => {
		if (result.status === 'rejected') throw result.reason;
		return result.value;
	});
}

export async function retryTimedModel<T>(
	run: PipelineRun,
	stage: Stage,
	call: () => Promise<T>,
	unit?: string
): Promise<T> {
	try {
		return await call();
	} catch (error) {
		if (!(error instanceof SonnetCallTimeout)) throw error;
		run.record({ event: 'model-retry', stage, unit });
		return call();
	}
}
