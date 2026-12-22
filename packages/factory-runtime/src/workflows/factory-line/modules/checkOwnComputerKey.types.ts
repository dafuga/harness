// @harness-uid u_owncompkey2
/** What the signature check found: whose kind of key signed the request. */
export interface ComputerCaller {
	verified: 'node' | 'shared' | 'admin';
	key: string;
}

export type ComputerDecision = { allowed: true; computer: string } | { allowed: false };
