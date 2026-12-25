import type { PrivateBrowserGateService } from './PrivateBrowserGateService';

export type PrivateBrowserKind = 'full' | 'light';
export type PrivateBrowserSwitchReason = 'sign-in' | 'page-failed' | 'person-asked';

/** `approval-needed` changes nothing: only a new iPhone approval can open the page another way. */
export type PrivateBrowserSwitchOutcome = 'switched' | 'failed' | 'approval-needed' | 'refused';

/** Kept by the executor only. It never reaches a screen or the agent. */
export interface PrivateBrowserSwitchRecord {
	at: string;
	startedBy: 'harness' | 'person';
	reason: PrivateBrowserSwitchReason;
	outcome: PrivateBrowserSwitchOutcome;
	/** The browser that runs after a completed switch. */
	browser?: PrivateBrowserKind;
}

export interface PrivateBrowserSwitchConfig {
	gate: PrivateBrowserGateService;
	/** Taken once, and only from the open session's own approval. */
	approval: { takeReopen(): boolean };
	/** Closes the browser, saves, and opens the other one in the same container. */
	reopen(signal: AbortSignal): Promise<PrivateBrowserKind>;
	record(entry: PrivateBrowserSwitchRecord): void;
}
