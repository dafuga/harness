// @harness-uid u_uhsrsey7pi
export type PrivateBrowserPhase =
	| 'blocked'
	| 'ready'
	| 'verification-required'
	| 'draining'
	| 'private'
	| 'disposing';

export interface PrivateBrowserCleanup {
	/** Close and drain all viewer and secret-delivery operations before returning. */
	revokeInput(): Promise<void>;
	/** Confirm all private form tabs are gone, including any restored after an executor restart. */
	disposeForm(): Promise<void>;
	/** Check the reviewed result in a separate safe page. No browser data leaves the executor. */
	verifyResult(): Promise<boolean>;
}

/** Keeps the agent out from the moment a person has control until a check passes, across restarts. */
export interface PrivateBrowserHold {
	readonly held: boolean;
	/** False when it could not be stored. Then nobody may get control. */
	keep(): boolean;
	release(): void;
}

export interface PrivateBrowserRequest {
	requestId: string;
	deviceId: string;
	expiresAt: number;
	expiry: ReturnType<typeof setTimeout>;
	extended: boolean;
	/** The agent was already held when this window opened. Only a finished retry can release it. */
	held: boolean;
	drained: Promise<boolean>;
	preparation: AbortController;
	native?: { controller: AbortController; drained: Promise<void> };
}

/** How a window ends: whether the page is checked, and whether the person finished it. */
export interface PrivateBrowserEnd {
	verify: boolean;
	cancelled: boolean;
	requestId?: string;
	/** Runs last, while everyone is still kept out. */
	step?(): Promise<unknown>;
}

export interface PrivateBrowserLease {
	endsInMs: number;
	extendable: boolean;
}

export type PrivateBrowserPreparation = (signal: AbortSignal) => Promise<void>;

export interface PrivateBrowserReceipt {
	readonly requestId: string;
	readonly outcome: 'completed' | 'aborted' | 'blocked';
}
