// @harness-uid u_hubparitygate1
/** Credential-free evidence that one isolated Hub environment is ready for signed-in parity. */
export interface HubParityEvidence {
	observedAt: string;
	environmentOwner: string;
	/** The isolated HTTPS origin the native build is pinned to. Never production for parity. */
	origin: string;
	buildRevision: string;
	database: { isolated: boolean; migrated: boolean };
	ownerSignIn: { configured: boolean; verified: boolean };
	handoff: { macBrowserReturn: boolean; iosSimulatorAdapter: boolean };
	overview: { authorized: boolean; populated: boolean };
	gatedItemIds?: string[];
	/** Presenting fixture replies as sign-in proof never satisfies the gate. */
	fixtureReplies?: boolean;
	/** An auth bypass never satisfies the gate. */
	authBypass?: boolean;
}

export type HubParityMode = 'signed-out' | 'signed-in-mac' | 'signed-in-ios';

export interface HubParityBlocker {
	prerequisite: string;
	reason: string;
	dependency: string;
}

export interface HubParityVerdict {
	mode: HubParityMode;
	ready: boolean;
	blockers: HubParityBlocker[];
	checkedAt: string;
}

/** What an unauthenticated probe may record: booleans and status codes only, never bodies. */
export interface HubParityProbe {
	configured: boolean;
	overviewUnauthStatus: number;
}
