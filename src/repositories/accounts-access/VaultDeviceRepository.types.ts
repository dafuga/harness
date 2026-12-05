// @harness-uid u_dbz3ravmb5

/** One enrolled phone; recovery devices may only read backups and never approve. */
export interface VaultDevice {
	id: string;
	role: 'approver' | 'recovery';
	/** Uncompressed P-256 public key, base64url, for background polling and challenges. */
	signingKey: string;
	/** Uncompressed P-256 public key, base64url, Face-ID-bound in Secure Enclave for decisions. */
	decisionKey?: string;
}

export interface VaultChallenge {
	nonce: string;
	expiresAt: number;
}

export interface VaultChallengeEntry {
	device: string;
	expiresAt: number;
	path?: string;
}

/** Validated intent for an enrolled device to acquire a route-scoped challenge. */
export interface VaultSignedChallengeScope {
	requestPath: string;
	responsePath: string;
	expiresAt: number;
}
