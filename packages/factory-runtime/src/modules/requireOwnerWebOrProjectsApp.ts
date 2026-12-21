// @harness-uid u_cjgqpmwx6f
import { identifyOwner } from './identifyOwner';
import type { OwnerDecision, OwnerSession } from './ownerSession.types';

/** Only the owner, signed in on the web or in the app with projects access. */
export function requireOwnerWebOrProjectsApp(
	session: OwnerSession | null | undefined,
	ownerId: string | null | undefined
): OwnerDecision {
	return identifyOwner(
		session,
		ownerId,
		(session) =>
			session.kind === 'browser' || (session.kind === 'native' && session.resource === 'projects')
	);
}
