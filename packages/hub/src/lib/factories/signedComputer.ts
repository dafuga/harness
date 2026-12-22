import { secretFingerprint } from '../../../../tracker-hub/src/lib/projects-sessions/auth/trackerSyncAuth';
import type { TrackerSyncRequest } from '../../../../../src/services/networking-security/TrackerSyncAuthService.types';
import type { ComputerKeys, SignedComputer } from './signedComputer.types';

/**
 * The guard of the signed computer routes in DecisionsServerFactory and ModelsServerFactory:
 * the signature is checked with the named computer's own key, then that the key is not
 * cancelled. Nothing is read before both hold.
 */
export async function signedComputer(
	keys: ComputerKeys,
	peer: string,
	request: TrackerSyncRequest,
	authorization: string | undefined,
	now: number
): Promise<SignedComputer | null> {
	const resolved = keys.authFor(peer);
	if (!resolved || !(await resolved.auth.verify(request, authorization, now))) return null;
	const key = await secretFingerprint(resolved.secret);
	return keys.isRevoked(key) ? null : { key, scoped: resolved.scoped };
}
