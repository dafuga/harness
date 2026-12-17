/** How the Worker verified a caller: its own node key, the shared key, or the import token. */
export type HubVerification = 'node' | 'shared' | 'admin';

export interface HubCaller {
	verified: HubVerification;
	/** Fingerprint of the secret the caller used. */
	key: string;
	/** Fingerprint an admin asks to revoke. */
	revoke?: string;
}

export type HubGateDecision = { refused: Response } | HubCaller;
