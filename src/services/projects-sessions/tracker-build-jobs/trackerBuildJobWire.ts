// @harness-uid u_vy7o36lhk4
import { z } from 'zod';
import { trackerArtifactSchema } from '../../../utils/projects-sessions/trackerPlanning';

export const trackerBuildJobPath = '/sync/build-jobs';
export const trackerBuildJobLeaseMs = 90_000;

export const trackerBuildApproval = z.object({
	item: z.string().regex(/^[a-z0-9]{6,32}$/),
	project: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,79}$/i),
	page: z.string().regex(/^[\p{L}\p{N}][\p{L}\p{N} _-]{0,119}$/u),
	question: z.string().regex(/^Review the (design|plan) \([a-f0-9]{12}\)\?$/),
	design: z.object({
		repo: z.string().max(200),
		commit: z.string().regex(/^[a-f0-9]{40}$/),
		name: z.string().max(64)
	}),
	input: trackerArtifactSchema
});

export const trackerBuildJob = trackerBuildApproval.extend({
	kind: z.enum(['design-change', 'plan', 'build']),
	feedback: z.string().max(2_000).optional(),
	token: z.uuid(),
	attempt: z.int().positive()
});

export const trackerBuildJobOutcome = z.union([
	z.object({ artifact: trackerArtifactSchema }),
	z.object({
		error: z.enum([
			'provider sign-in is required',
			'the project folder is unavailable',
			'step not available on this CLI',
			'the command failed'
		])
	})
]);

export const trackerBuildJobRequest = z.discriminatedUnion('action', [
	z.object({ action: z.literal('claim') }),
	z.object({ action: z.literal('renew'), token: z.uuid() }),
	z.object({ action: z.literal('finish'), token: z.uuid(), outcome: trackerBuildJobOutcome })
]);
