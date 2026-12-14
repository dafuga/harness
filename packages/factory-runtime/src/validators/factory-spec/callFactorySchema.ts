// @harness-uid u_6cn253zpgx
import { z } from 'zod';
import type { FactoryCallFactoryConfig } from './FactoryCallFactory.types';

const nonEmpty = z.string().trim().min(1);

export const callFactoryConfigSchema: z.ZodType<FactoryCallFactoryConfig> = z.object({
	factory: nonEmpty,
	flow: nonEmpty.optional(),
	modes: z
		.array(z.enum(['mock', 'live']))
		.min(1)
		.optional(),
	budgetUsd: z.number().min(0).optional(),
	timeoutMs: z.number().int().positive().optional(),
	inputMap: z.record(nonEmpty, nonEmpty).optional()
});
