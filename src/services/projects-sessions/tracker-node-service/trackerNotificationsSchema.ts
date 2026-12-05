// @harness-uid u_gvqtr5mdwv
import { isAbsolute } from 'node:path';
import { z } from 'zod';

const absolutePath = z.string().refine(isAbsolute);
const id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/);

/** Where a Tracker node delivers its notifications and how unrouted events are handled. */
export const trackerNotificationsSchema = z.strictObject({
	targets: z.record(
		id,
		z.union([
			z.strictObject({ url: z.string(), bearerFile: absolutePath.optional() }),
			z.strictObject({
				cli: z.enum(['claude', 'codex']),
				session: id.regex(/^[^.]+$/),
				tmux: absolutePath
			}),
			z.strictObject({ script: absolutePath })
		])
	),
	itemCallbacks: z.array(id).optional(),
	commandCallbacks: z.record(id, id).optional(),
	chiefOfStaff: id.optional(),
	webhook: id.optional(),
	routes: z
		.record(
			id,
			z.strictObject({
				target: id,
				aliases: z.array(z.string().min(1).max(80)).max(20).optional()
			})
		)
		.optional(),
	unrouted: z
		.partialRecord(
			z.enum([
				'needs_daniel',
				'due',
				'blocked',
				'done',
				'resolved',
				'changed',
				'recurring_due',
				'autolaunch'
			]),
			z.enum(['cos', 'drop'])
		)
		.optional(),
	suggestions: z.array(z.string().min(1).max(120)).max(30).optional()
});
