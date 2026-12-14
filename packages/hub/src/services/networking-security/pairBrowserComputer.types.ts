// @harness-uid u_ccsgqw42px
import type { RemoteKeyPair } from '../../../../remote/src/index';

export interface BrowserPairing {
	/** The computer's address on this Hub, without its origin. */
	host: string;
	hostId: string;
	/** Aborted when the connection is closed; nothing is paired after that. */
	signal: AbortSignal;
	/** This browser's stored keys for the computer. Without it, new ones are made. */
	keys?: (hostId: string) => Promise<RemoteKeyPair>;
}
