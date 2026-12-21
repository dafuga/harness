// @harness-uid u_xxbd42y2nm
import type { OwnerDecision, OwnerSession } from './ownerSession.types';

/** Shared first half of every owner check: a session, a configured owner, the same person. */
export function identifyOwner(
	session: OwnerSession | null | undefined,
	ownerId: string | null | undefined,
	scoped: (session: OwnerSession) => boolean
): OwnerDecision {
	if (!session) return 'no-session';
	if (!ownerId?.trim() || session.actor.id !== ownerId) return 'not-owner';
	return scoped(session) ? 'allowed' : 'wrong-scope';
}
