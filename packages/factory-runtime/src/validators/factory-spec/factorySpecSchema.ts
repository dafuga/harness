// @harness-uid u_a3dhecfxqa
import { z } from 'zod';
import { callFactoryConfigSchema } from './callFactorySchema';
import type {
	FactoryFailurePolicy,
	FactoryPlacement,
	FactorySpec,
	FactoryStep
} from './FactorySpec.types';

export const MILESTONE_2_RESERVED_KEYS: Readonly<Record<string, string>> = {
	approval: 'approval waits',
	approvalWait: 'approval waits',
	waitForApproval: 'approval waits',
	rework: 'rework loops',
	reworkLoop: 'rework loops',
	reworkEdges: 'rework loops',
	subFactory: 'factory-uses-factory composition',
	usesFactory: 'factory-uses-factory composition',
	childFactory: 'factory-uses-factory composition',
	factories: 'factory-uses-factory composition',
	locks: 'locks on shared state',
	sharedLocks: 'locks on shared state',
	stateLocks: 'locks on shared state',
	isolation: 'isolation inside AI steps',
	aiIsolation: 'isolation inside AI steps',
	sandbox: 'isolation inside AI steps'
};

export const PLACEMENT_PATTERN: RegExp = /^(client|server|host:[A-Za-z0-9._-]+)$/;
export const FAILURE_POLICY_PATTERN: RegExp = /^(stop|continue|retry:[1-9][0-9]*)$/;

const nonEmpty = z.string().trim().min(1);

const permissionLimitsSchema = z
	.object({
		maxPerRun: z.number().int().positive().optional(),
		maxPerHour: z.number().int().positive().optional(),
		maxPerDay: z.number().int().positive().optional(),
		maxSpendUsd: z.number().min(0).optional(),
		readOnly: z.boolean().optional()
	})
	.refine((limits) => Object.keys(limits).length > 0, {
		message: 'Permission limits must declare at least one bound or readOnly.'
	});

const effortSchema = z.enum(['low', 'medium', 'high', 'max']);

export const aiLadderRungSchema = z.object({
	model: nonEmpty,
	effort: effortSchema,
	maxBudgetUsd: z.number().positive().optional()
});

const aiConfigSchema = z.object({
	model: nonEmpty,
	effort: effortSchema,
	modelRoute: z.enum(['fixed', 'table', 'tracker-pick']).optional(),
	fallbackOrder: z.array(nonEmpty).min(1),
	modelLadder: z.array(aiLadderRungSchema).min(1).optional(),
	promptFile: nonEmpty,
	tools: z.array(nonEmpty),
	spendCap: z.object({
		perRunUsd: z.number().positive(),
		perMinuteUsd: z.number().positive()
	}),
	timeoutMs: z.number().int().positive(),
	validationCheck: z.object({
		name: nonEmpty,
		mode: z.enum(['schema', 'code', 'shape']),
		schema: nonEmpty.optional()
	})
});

const placementSchema = z
	.string()
	.regex(
		PLACEMENT_PATTERN,
		'Placement must be "client", "server", or "host:<name>".'
	) as z.ZodType<FactoryPlacement>;

const failurePolicySchema = z
	.string()
	.regex(
		FAILURE_POLICY_PATTERN,
		'Failure policy must be "stop", "continue", or "retry:<N>" with positive integer N.'
	) as z.ZodType<FactoryFailurePolicy>;

const stepBaseSchema = z.object({
	id: nonEmpty,
	summary: nonEmpty,
	inputs: z.array(nonEmpty),
	outputs: z.array(nonEmpty),
	after: z.array(nonEmpty).optional(),
	parallelGroup: nonEmpty.optional(),
	join: z.array(nonEmpty).optional(),
	placement: placementSchema,
	placementDetails: z
		.object({
			mode: z.enum(['native', 'docker', 'durable-object']).optional(),
			resourceLease: z.boolean().optional(),
			mockLocalFallback: z.boolean().optional()
		})
		.optional(),
	outsideActions: z.array(nonEmpty).optional(),
	retries: z
		.object({
			maxAttempts: z.number().int().positive(),
			backoffMs: z.number().int().min(0).optional(),
			retryInfrastructure: z.boolean().optional()
		})
		.optional(),
	fixLoop: z
		.object({
			maxRounds: z.number().int().positive(),
			exitCheck: nonEmpty
		})
		.optional(),
	failurePolicy: failurePolicySchema.optional(),
	mock: z.object({
		mode: z.enum(['fixture', 'scripted-replay', 'noop', 'local-fake']),
		fixture: nonEmpty.optional(),
		refusePaidCalls: z.boolean().optional()
	}),
	receipt: z
		.object({
			recordCost: z.boolean().optional(),
			recordInputsHash: z.boolean().optional(),
			resumable: z.boolean().optional()
		})
		.optional()
});

const codeStepSchema = stepBaseSchema.extend({
	kind: z.literal('code'),
	ai: z.never().optional()
});

const aiStepSchema = stepBaseSchema.extend({
	kind: z.literal('ai'),
	ai: aiConfigSchema
});
const callFactoryStepSchema = stepBaseSchema.extend({
	kind: z.literal('call-factory'),
	callFactory: callFactoryConfigSchema,
	ai: z.never().optional()
});
export const factoryStepSchema: z.ZodType<FactoryStep> = z.discriminatedUnion('kind', [
	codeStepSchema,
	aiStepSchema,
	callFactoryStepSchema
]);

const fieldSpecSchema = z.object({
	name: nonEmpty,
	type: nonEmpty,
	description: nonEmpty
});

export const factorySpecSchema: z.ZodType<FactorySpec> = z.object({
	schemaVersion: z.literal(1),
	name: nonEmpty,
	summary: nonEmpty,
	context: z.object({
		app: nonEmpty,
		environment: z.enum(['mock', 'test', 'live']),
		actsFor: nonEmpty,
		readableData: z.array(nonEmpty)
	}),
	budget: z.object({
		maxRunUsd: z.number().positive(),
		reserveBeforeCallUsd: z.number().min(0),
		onCap: z.enum(['stop', 'flag', 'skip']).optional()
	}),
	permissions: z.array(
		z.object({
			action: nonEmpty,
			scope: nonEmpty,
			limits: permissionLimitsSchema
		})
	),
	parallelGroups: z
		.array(
			z.object({
				id: nonEmpty,
				fanOut: z.enum(['static', 'runtime']),
				concurrencyLimit: z.number().int().positive(),
				joinStep: nonEmpty
			})
		)
		.optional(),
	steps: z.array(factoryStepSchema).min(1),
	interface: z.object({
		inputs: z.array(fieldSpecSchema),
		outputs: z.array(fieldSpecSchema),
		errors: z.array(z.object({ code: nonEmpty, when: nonEmpty }))
	}),
	states: z.object({
		initial: nonEmpty,
		terminal: z.array(nonEmpty).min(1),
		nodes: z.array(z.object({ id: nonEmpty, description: nonEmpty })).min(1),
		transitions: z.array(z.object({ from: nonEmpty, to: nonEmpty, on: nonEmpty }))
	}),
	flows: z
		.array(z.object({ name: nonEmpty, steps: z.array(nonEmpty).min(1), description: nonEmpty }))
		.min(1),
	failures: z.array(z.object({ action: nonEmpty, failure: nonEmpty, handling: nonEmpty })),
	data: z.array(
		z.object({
			name: nonEmpty,
			owner: nonEmpty,
			fields: z.array(nonEmpty).min(1),
			persistence: z.enum(['memory', 'database', 'git', 'external'])
		})
	)
});
