import type { TrackerSyncAuth } from '../../../../tracker-hub/src/lib/projects-sessions/auth/trackerSyncAuth';

export interface ComputerKeys {
	/** The named computer's key, as `resolveHubAuth(env, peer)` answers it. */
	authFor(
		peer: string
	): { auth: TrackerSyncAuth; scoped: boolean; secret: string } | null | undefined;
	/** Required: there is no default that lets a cancelled key in. */
	isRevoked(key: string): boolean;
}

export interface SignedComputer {
	/** Fingerprint of the key that signed, to ask again before an answer leaves. */
	key: string;
	scoped: boolean;
}
