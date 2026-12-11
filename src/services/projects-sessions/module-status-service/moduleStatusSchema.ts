// @harness-uid u_mpqn6idzuo
import { z } from 'zod';

const count = z.number().int().nonnegative().max(1_000_000);
const revision = z.string().regex(/^[0-9a-f]{40,64}$/);
const projectStatus = z.object({
	project: z.enum(['harness', 'harbor']),
	main: revision.nullable(),
	planRevision: revision.nullable(),
	total: count.nullable(),
	unscoped: count,
	contracts: z
		.object({ written: count, reviewed: count, missing: count, exempt: count })
		.nullable(),
	modules: z
		.object({
			built: count,
			landed: count,
			failed: count.nullable(),
			queued: count.nullable(),
			running: count.nullable()
		})
		.nullable(),
	lastHour: z
		.array(
			z.object({
				device: z
					.string()
					.regex(/^[\w.-]{1,80}$/)
					.nullable(),
				built: count
			})
		)
		.max(100),
	etaHours: z.number().nonnegative().nullable(),
	queueRevisions: z.array(revision).max(100),
	queuesUnavailable: count,
	unmatchedJobs: count
});

export const moduleStatusSchema = z.object({
	asOf: z.iso.datetime(),
	projects: z
		.array(projectStatus)
		.length(2)
		.refine((projects) => new Set(projects.map((row) => row.project)).size === 2)
});
