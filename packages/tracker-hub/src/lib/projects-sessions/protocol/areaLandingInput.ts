import { z } from 'zod';
import { TrackerHubInputError } from './TrackerHubInputError';
import { parseBody } from './hubRoutes';

const repo = z
	.string()
	.max(200)
	.regex(/^[\w.-]+\/[\w.-]+$/)
	.toLowerCase();
const area = z
	.string()
	.min(1)
	.max(1024)
	.refine(
		(path) =>
			path === '.' ||
			(!/[\\\p{Cc}]/u.test(path) &&
				path.split('/').every((part) => part && part !== '.' && part !== '..'))
	);
const claim = z.strictObject({
	repo,
	id: z.string().min(1).max(80),
	token: z.string().min(1).max(256),
	attempt: z.int().positive().default(1),
	project: z.string().min(1).max(200).optional(),
	areas: z.array(area),
	inferred: z.array(area).default([]),
	mode: z.enum(['replace', 'release']).optional()
});
const sha = z.string().regex(/^[a-f0-9]{40}$/);
const landing = z
	.strictObject({
		repo,
		ticket: z.uuid(),
		id: z
			.string()
			.regex(/^[a-z0-9-]{1,80}$/i)
			.optional(),
		pr: z.int().positive().optional(),
		action: z.enum([
			'wait',
			'renew',
			'release',
			'inspect',
			'authorize',
			'lookup-receipt',
			'record-receipt'
		]),
		head: sha.optional(),
		base: sha.optional(),
		tree: sha.optional(),
		mode: z.enum(['focused', 'release']).optional(),
		checkCount: z.int().positive().optional(),
		requestId: z.string().max(120).optional()
	})
	.refine((req) => req.action.endsWith('-receipt') || Boolean(req.id && req.pr));

export function readClaim(body: string, node: string) {
	const parsed = claim.safeParse(parseBody(body));
	if (!parsed.success) throw new TrackerHubInputError(400, 'invalid Tracker area claim');
	return { ...parsed.data, node };
}
export function readLanding(body: string, node: string) {
	const parsed = landing.safeParse(parseBody(body));
	if (!parsed.success) throw new TrackerHubInputError(400, 'invalid Tracker landing request');
	return { ...parsed.data, node };
}
