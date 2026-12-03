// @harness-uid u_kw7hf3onif
import { z } from 'zod';

const stage = z.object({
	stage: z.enum(['contracts', 'code', 'tester']),
	actor: z.string(),
	result: z.enum(['pass', 'fail']),
	detail: z.string(),
	minutes: z.number().nonnegative(),
	costUsd: z.number().nonnegative(),
	cause: z.enum(['code', 'contract', 'budget', 'spawn']).optional()
});

const part = z.object({
	name: z.string(),
	kind: z.enum(['component', 'section', 'page']),
	component: z.string(),
	description: z.string(),
	image: z.string().nullable().optional(),
	decision: z.string().optional(),
	target: z.string(),
	test: z.string(),
	task: z.string(),
	uses: z.array(z.string()),
	reused: z.boolean(),
	module: z.string().optional(),
	registered: z.string().optional(),
	checkpoint: z.string().optional(),
	landed: z.string().optional(),
	stages: z.array(stage)
});

/** The receipt's record of a page built bottom-up through the Harness task queue. */
export const taskBuildSchema = z.object({
	plan: z.string(),
	target: z.string(),
	codeModel: z.string(),
	intelligence: z.enum(['low', 'medium', 'high', 'xhigh', 'max']),
	feature: z.string(),
	worker: z.string(),
	featureAdded: z.boolean().optional(),
	concurrency: z.number().int().positive().optional(),
	reserveUsd: z.number().positive().optional(),
	judge: z
		.object({
			rows: z.string(),
			hash: z.string(),
			out: z.string(),
			libs: z.string().optional()
		})
		.optional(),
	parts: z.array(part)
});
