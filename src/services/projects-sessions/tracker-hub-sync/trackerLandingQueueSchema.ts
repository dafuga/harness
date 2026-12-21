// @harness-uid u_jkomno4o5u
import { z } from 'zod';
import type { LandingRequest, ReplayRequest } from './trackerLandingQueue.types';
import { replayRequest } from './trackerReplayFreeze';

const sha = z.string().regex(/^[a-f0-9]{40}$/);

export const checkReceipt = z.object({
	base: sha,
	tree: sha,
	head: sha,
	mode: z.enum(['focused', 'release']),
	host: z.string().min(1),
	checkCount: z.int().positive(),
	requestId: z.string().max(120).optional(),
	recordedAt: z.int().nonnegative()
});

export const mergeRequest = z.strictObject({
	action: z.enum([
		'wait',
		'renew',
		'authorize',
		'release',
		'inspect',
		'lookup-receipt',
		'record-receipt'
	]),
	ticket: z.uuid(),
	id: z
		.string()
		.regex(/^[a-z0-9-]{1,80}$/i)
		.optional(),
	repo: z
		.string()
		.regex(/^[\w.-]+\/[\w.-]+$/)
		.max(200),
	pr: z.int().positive().optional(),
	base: sha.optional(),
	head: sha.optional(),
	tree: sha.optional(),
	mode: z.enum(['focused', 'release']).optional(),
	checkCount: z.int().positive().optional(),
	requestId: z.string().max(120).optional()
});

export const landingRequest = z.union([mergeRequest, replayRequest]);

export const landingDecision = z.object({
	allowed: z.boolean(),
	holders: z.array(z.string()).optional(),
	reason: z.string(),
	freezeTicket: z.uuid().optional(),
	pinned: z.object({ ticket: z.uuid(), base: sha, head: sha }).nullish(),
	receipt: checkReceipt.nullish()
});

export const isReplayRequest = (req: LandingRequest | ReplayRequest): req is ReplayRequest =>
	req.action === 'freeze' || req.action === 'thaw';

export function validActionFields(req: LandingRequest | ReplayRequest): boolean {
	if (isReplayRequest(req)) return Boolean(req.id);
	if (req.action === 'lookup-receipt' || req.action === 'record-receipt') return true;
	return Boolean(req.id && req.pr);
}
