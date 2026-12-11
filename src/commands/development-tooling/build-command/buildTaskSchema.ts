// @harness-uid u_kw7hf3onif
import { z } from 'zod';

const way = z.enum(['script-wire', 'wire', 'write']);
const rungs = ['script-wire', 'wire-1', 'wire-2', 'write-1', 'write-2', 'write-3'] as const;
/** The names receipts kept before #1443 hold for the same rungs: they are still read. */
const legacyRungs = [
	'haiku-wire-1',
	'haiku-wire-2',
	'haiku-write-1',
	'haiku-write-2',
	'haiku-write-3'
] as const;
const ladderStep = z.enum([...rungs, ...legacyRungs]);

const stage = z.object({
	stage: z.enum(['contracts', 'code', 'tester']),
	actor: z.string(),
	result: z.enum(['pass', 'fail']),
	detail: z.string(),
	minutes: z.number().nonnegative(),
	queuedMinutes: z.number().nonnegative().optional(),
	costUsd: z.number().nonnegative(),
	costRangeUsd: z
		.object({ minimumUsd: z.number().nonnegative(), maximumUsd: z.number().nonnegative() })
		.optional(),
	turns: z.number().int().nonnegative().optional(),
	cause: z
		.enum(['code', 'contract', 'budget', 'spawn', 'compat', 'auth', 'infra', 'differs'])
		.optional(),
	way: way.optional(),
	step: ladderStep.optional(),
	computer: z.string().optional()
});

const ran = z.object({
	file: z.string(),
	group: z.enum(['existing', 'users', 'added']),
	result: z.enum(['pass', 'fail'])
});
const part = z.object({
	name: z.string(),
	kind: z.enum(['layout', 'component', 'section', 'page']),
	existing: z.object({ match: z.string().optional() }).optional(),
	extended: z.string().optional(),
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
	scaffold: z.enum(['atomic', 'plain']).optional(),
	checkpoint: z.string().optional(),
	landed: z.string().optional(),
	way: way.optional(),
	step: ladderStep.optional(),
	computer: z.string().optional(),
	handoff: z
		.object({
			evidence: z.string().optional(),
			doctor: z.string().optional(),
			reason: z.string().optional(),
			rows: z.number().int().nonnegative().optional()
		})
		.optional(),
	action: z.enum(['keep', 'edit', 'new', 'replace']).optional(),
	base: z.string().optional(),
	unit: z.string().optional(),
	tests: z
		.object({
			existing: z.array(z.string()),
			users: z.array(z.string()),
			added: z.array(z.string()),
			results: z.array(ran).optional()
		})
		.optional(),
	previousImage: z.string().nullable().optional(),
	compatible: z.string().optional(),
	reason: z.string().optional(),
	refusal: z.string().optional(),
	stages: z.array(stage)
});

const reuseUnit = z.object({
	name: z.string(),
	import: z.string(),
	source: z.string(),
	kit: z.boolean(),
	purpose: z.string(),
	props: z.string()
});

/** The receipt's record of a page built bottom-up through the Harness task queue. */
export const taskBuildSchema = z.object({
	plan: z.string(),
	target: z.string(),
	codeModel: z.string(),
	coderNamed: z.boolean().optional(),
	intelligence: z.enum(['low', 'medium', 'high', 'xhigh', 'max']),
	eyeModel: z.string().optional(),
	feature: z.string(),
	worker: z.string(),
	featureAdded: z.boolean().optional(),
	base: z.string().optional(),
	changeOut: z.string().optional(),
	concurrency: z.number().int().positive().optional(),
	reserveUsd: z.number().positive().optional(),
	judge: z
		.object({
			rows: z.string(),
			hash: z.string(),
			out: z.string(),
			libs: z.string().optional(),
			notes: z.array(z.string()).optional()
		})
		.optional(),
	reuse: z.object({ file: z.string(), units: z.array(reuseUnit) }).optional(),
	selected: z.array(z.string()).min(1).optional(),
	dropped: z
		.array(z.object({ part: z.string(), reason: z.string(), target: z.string() }))
		.optional(),
	sheet: z.object({ path: z.string().optional(), reason: z.string().optional() }).optional(),
	parts: z.array(part)
});

const listedPart = part.extend({
	registry: z
		.object({
			mark: z.enum(['reuse-existing', 'reuse-planned', 'new-shared', 'page-specific']),
			...{ component: z.string().optional(), target: z.string().optional() },
			...{ owner: z.string().optional(), branch: z.string().optional() },
			...{ commit: z.string().optional(), backdrop: z.boolean().optional() },
			state: z.enum(['reuse', 'wait', 'build', 'differs']).optional(),
			...{ published: z.boolean().optional(), reason: z.string().optional() }
		})
		.optional()
});

/** The receipt's record of a task build, with what each part is on the shared-component list. */
export const listedTaskBuild = taskBuildSchema.extend({ parts: z.array(listedPart) });
