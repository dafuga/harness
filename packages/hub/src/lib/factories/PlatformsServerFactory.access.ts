import { checkAccess } from '@dafuga01/factory-runtime/modules/checkAccess';
import { respond } from '@dafuga01/factory-runtime/modules/respond';
import type { SessionRecord } from '../../models/accounts-access/HubAuthStore.types';
import type { PlatformsServerDeps } from '../../routes/api/projects/[project]/platforms/servePlatforms.types';

const allow = [{ kind: 'browser' }, { kind: 'native', resource: 'projects' }] as const;
const ownerOnly = checkAccess({ who: 'owner', allow });
const signedIn = checkAccess({ who: 'signed-in', allow });

export const platformsReplies = respond({
	refusals: {
		hidden: [404, 'not-found'],
		method: [405, 'method-denied'],
		input: [400, 'invalid-input'],
		origin: [403, 'origin-denied'],
		mismatch: [409, 'PROJECT_COMMIT_MISMATCH'],
		unavailable: [503, 'unavailable']
	}
});

/** @pure The session as the access rule reads it: the actor id without outer spaces. */
export const platformsAccessSession = (session: SessionRecord | null | undefined) =>
	session && {
		kind: session.kind,
		resource: session.resource,
		actor: { id: session.actor.id?.trim() ?? '' }
	};

/** The owner, or any signed-in actor when the caller configures no owner. A blank owner refuses. */
export async function platformsActor(
	request: Request,
	{ ownerId, sessions }: Pick<PlatformsServerDeps, 'ownerId' | 'sessions'>
) {
	if (ownerId !== undefined && !ownerId.trim()) return null;
	const session = await sessions?.resolve(request);
	const seen = platformsAccessSession(session);
	const decision = ownerId === undefined ? signedIn(seen) : ownerOnly(seen, ownerId.trim());
	return session && decision.allowed ? { actorId: decision.actorId, session } : null;
}
