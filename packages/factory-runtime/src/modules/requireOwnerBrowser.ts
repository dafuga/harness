// @harness-uid u_mquhajwkim
import { identifyOwner } from './identifyOwner';
import type { OwnerDecision, OwnerSession } from './ownerSession.types';

/** Only the owner in a web browser. */
export function requireOwnerBrowser(
	session: OwnerSession | null | undefined,
	ownerId: string | null | undefined
): OwnerDecision {
	return identifyOwner(
		session,
		ownerId,
		(session) => session.kind === 'browser'
	);
}
