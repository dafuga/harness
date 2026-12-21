// @harness-uid u_uncvikb5mj
import { identifyOwner } from './identifyOwner';
import type { OwnerDecision, OwnerSession } from './ownerSession.types';

/** Only the owner with projects access, on any session kind. */
export function requireOwnerProjectsSession(
	session: OwnerSession | null | undefined,
	ownerId: string | null | undefined
): OwnerDecision {
	return identifyOwner(
		session,
		ownerId,
		(session) => session.resource === 'projects'
	);
}
