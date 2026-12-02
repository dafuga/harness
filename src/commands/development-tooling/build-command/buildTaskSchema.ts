// @harness-uid u_kw7hf3onif
import { z } from 'zod';

const stage = z.object({
	stage: z.enum(['contracts', 'code', 'tester']),
	actor: z.string(),
	result: z.enum(['pass', 'fail']),
	detail: z.string(),
	minutes: z.number().nonnegative(),
	costUsd: z.number().nonnegative()
});

/** The receipt's record of a page handed to the Harness task queue. */
export const taskBuildSchema = z.object({
	plan: z.string(),
	target: z.string(),
	test: z.string(),
	codeModel: z.string(),
	intelligence: z.enum(['low', 'medium', 'high', 'xhigh', 'max']),
	feature: z.string(),
	task: z.string(),
	worker: z.string(),
	module: z.string().optional(),
	registered: z.string().optional(),
	checkpoint: z.string().optional(),
	stages: z.array(stage)
});
