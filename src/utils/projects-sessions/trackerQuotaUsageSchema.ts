// @harness-uid u_ygm7bi6m2p
import { z } from 'zod';

const total = z.object({
	tokens: z.int().positive(),
	weight: z.number().nonnegative(),
	unpricedTokens: z.int().nonnegative()
});

const session = z.string().regex(/^[a-z0-9]{1,32}$/);
const models = z.enum([
	'Claude Fable',
	'Claude Opus',
	'Claude Sonnet',
	'Claude Haiku',
	'Codex Sol',
	'Codex Terra',
	'Codex Luna',
	'Gemini',
	'Other models'
]);
const window = z.object({
	consumerListTruncated: z.literal(true).optional(),
	models: total.extend({ model: models }).array().max(9),
	consumers: total.extend({ session, itemId: session.optional() }).array().max(250)
});

const escalation = z.object({
	at: z.int().nonnegative(),
	itemId: session,
	runId: z.int().positive().optional(),
	fromModel: z.string().min(1).max(80),
	toModel: z.string().min(1).max(80),
	signal: z.string().min(1).max(64),
	reason: z.string().min(1).max(240),
	outcome: z.enum(['relaunched', 'needs_daniel'])
});

export const trackerQuotaUsageSchema = z.object({
	at: z.int().nonnegative(),
	sources: z.enum(['claude', 'codex', 'gemini']).array().max(3),
	hour: window,
	day: window,
	escalations: escalation.array().max(100).optional()
});

export const trackerFleetQuotaUsage = z
	.object({ node: z.string().regex(/^[a-zA-Z0-9.-]{1,128}$/), usage: trackerQuotaUsageSchema })
	.array()
	.max(100);
