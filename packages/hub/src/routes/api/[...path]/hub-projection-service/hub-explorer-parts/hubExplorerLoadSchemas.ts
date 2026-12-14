import { z } from 'zod';

const namedField = z.object({ name: z.string(), type: z.string() }).passthrough();

const factoryStepSchema = z
	.object({
		id: z.string(),
		name: z.string().optional(),
		summary: z.string().optional().default(''),
		kind: z.string().optional().default(''),
		inputs: z.array(z.string()).optional().default([]),
		outputs: z.array(z.string()).optional().default([]),
		placement: z.string().optional(),
		apiRequest: z.string().optional(),
		api: z.string().optional(),
		mock: z.object({ mode: z.string().optional() }).passthrough().optional()
	})
	.passthrough();

export const factoryDocSchema = z
	.object({
		name: z.string(),
		summary: z.string().optional().default(''),
		context: z.object({ environment: z.string().optional() }).passthrough().optional(),
		steps: z.array(factoryStepSchema).optional().default([]),
		interface: z
			.object({
				inputs: z.array(namedField).optional().default([]),
				outputs: z.array(namedField).optional().default([]),
				errors: z
					.array(z.union([z.string(), z.object({ code: z.string() }).passthrough()]))
					.optional()
					.default([])
			})
			.passthrough()
			.optional()
	})
	.passthrough();

export const receiptSchema = z
	.object({
		status: z.string().optional(),
		steps: z
			.array(
				z
					.object({
						stepId: z.string(),
						verdicts: z.array(z.object({ passed: z.boolean() }).passthrough()).optional()
					})
					.passthrough()
			)
			.optional()
	})
	.passthrough();

export const buildRegistrySchema = z
	.object({
		parts: z.record(
			z.string(),
			z
				.object({
					unitId: z.string(),
					status: z.string().optional(),
					owners: z.array(z.string()).optional(),
					firstWriter: z.string().optional()
				})
				.passthrough()
		)
	})
	.passthrough();
