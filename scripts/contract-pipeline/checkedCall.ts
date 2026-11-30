// @harness-uid u_h2cj5iwl23
import type { z } from 'zod';
import type { PipelineRun, Stage } from './pipeline.types';

export async function checkedCall<T>(
	request: {
		stage: Stage;
		unit: string;
		unitCount?: number;
		prompt: string;
		schema: z.ZodType<T>;
		check: (data: T) => void;
	},
	run: PipelineRun
): Promise<T> {
	const { stage, unit, unitCount, prompt, schema, check } = request;
	const first = await run.call(stage, schema, prompt, unit, unitCount);
	try {
		check(first);
		return first;
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		run.record({ event: 'checker-rejected', stage, unit, reason });
		const revised = await run.call(
			stage,
			schema,
			prompt + '\nCorrect this exact checker error: ' + reason,
			unit,
			unitCount
		);
		try {
			check(revised);
		} catch (second) {
			run.record({ event: 'checker-rejected', stage, unit, reason: (second as Error).message });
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
