// @harness-uid u_ofqeyc2lof
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { stableJson } from '../../src/utils/development-tooling/stableJson';
import type { ModuleTask } from '../../src/repositories/agents-providers/ModuleTaskRepository.types';

const gitId = z.string().regex(/^[0-9a-f]{40}$/);
const digest = z.string().regex(/^[0-9a-f]{64}$/);
export const taskId = z
	.string()
	.regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/)
	.max(150);
export const repositoryId = z
	.string()
	.regex(/^[A-Za-z0-9][A-Za-z0-9_.-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*$/)
	.max(200);

export const assignmentSchema = z.strictObject({
	version: z.literal(1),
	repository: repositoryId,
	sourceCommit: gitId,
	sourceTree: gitId,
	queueRevision: gitId,
	contractHash: digest,
	assignmentId: taskId,
	dispatchAttempt: z.uuid()
});

export const reservationSchema = z.strictObject({ assignment: assignmentSchema, attempt: digest });

export const checkpointReceiptSchema = z.strictObject({
	assignment: assignmentSchema,
	attempt: digest,
	checkpoint: gitId,
	review: z.strictObject({
		verdict: z.literal('accepted'),
		at: z.iso.datetime(),
		evidence: z.strictObject({
			commit: gitId,
			record: digest,
			scope: z.enum(['entity', 'full']),
			checks: z.number().int().nonnegative()
		})
	})
});

export function contractDigest(contract: ModuleTask['wantedContract']): string {
	return createHash('sha256').update(stableJson(contract)).digest('hex');
}

export function attemptDigest(token: string): string {
	return createHash('sha256').update(token).digest('hex');
}
