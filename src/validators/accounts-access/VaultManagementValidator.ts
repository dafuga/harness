// @harness-uid u_3on7v2pdwd
import { z } from 'zod';
import { ExpectedCliError } from '../../core/development-tooling/errors';
import type { VaultManagementOperation } from './VaultManagementValidator.types';
import type { VaultManagementResponse } from './VaultManagementValidator.types';

const id = z.string().regex(/^[0-9a-f]{32}$/u);
const timestamp = z.number().int().nonnegative();
const identifier = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/u);
const computer = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,252}$/u);
const request = z.object({
	requestId: id,
	itemId: z.string().regex(/^[a-z0-9]{6,40}$/u),
	service: identifier,
	action: identifier,
	computer,
	sentAt: timestamp,
	expiresAt: timestamp,
	status: z.enum(['pending', 'approved', 'denied', 'delivered', 'expired', 'canceled']),
	sessionKeyFingerprint: z.string().regex(/^[0-9a-f]{64}$/u)
});
const device = z.object({
	name: identifier,
	lastPollAt: timestamp.nullable(),
	lastPollStatus: z.number().int().min(100).max(599).nullable(),
	pushEnabled: z.boolean().nullable(),
	faceIdKeyEnrolled: z.boolean(),
	pendingRequestsSeen: z.number().int().nonnegative().nullable()
});
export const responses = {
	requests: z.object({ requests: z.array(request).max(80) }),
	request,
	cancel: z.object({ requestId: id, status: z.literal('canceled') }),
	resend: z.object({ requestId: id, status: z.literal('retry-requested') }),
	devices: z.object({
		computers: z.array(z.object({ name: computer, status: z.literal('connected') })).max(1),
		approvers: z.array(device).max(8)
	})
};

/** Validate broker replies and serialize only the public fields defined by the management protocol. */
export class VaultManagementValidator {
	request(requestId?: string): { requestId?: string } {
		if (requestId === undefined) return {};
		if (!id.safeParse(requestId).success)
			throw new ExpectedCliError('Use the full Vault request ID.');
		return { requestId };
	}

	response(operation: VaultManagementOperation, data: unknown): VaultManagementResponse {
		const result = responses[operation].safeParse(data);
		if (!result.success)
			throw new ExpectedCliError('The Vault broker returned an invalid management response.');
		return result.data;
	}
}
