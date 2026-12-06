// @harness-uid u_n4alnymclf
import { z } from 'zod';

const counters = z.object({ current: z.int().nonnegative(), target: z.int().nonnegative() });

/** Live host-local counts, shared by Tracker machines and Hub computer details. */
export const hostConcurrencySchema = z.object({
	sessions: counters,
	checks: counters,
	reason: z.string().max(160).optional()
});

export type { HostConcurrency } from './hostConcurrency.types';
