// @harness-uid u_bl6xl2h4a3
import type { TrackerPersistenceService } from '../TrackerPersistenceService';

/** All that reading the allowance and balance needs. */
export type TrackerCodexCreditsMeta = Pick<TrackerPersistenceService, 'getMeta'>;

/** A cleared allowance keeps its time, so clearing on the hub also reaches every computer. */
export interface TrackerCodexCreditsGrant {
	model: string | null;
	until: string | null;
	floor: number | null;
	set_at: number;
}

export interface TrackerCodexCreditsAllowance {
	model: string;
	until: string;
	floor: number;
	set_at: number;
}

export interface TrackerCodexCreditBalance {
	balance: string;
	at: number;
	usedPercent?: number;
}

/** An allow-credits request as it arrives; a null model cancels. */
export interface TrackerCodexCreditsRequest {
	provider?: unknown;
	model?: unknown;
	until?: unknown;
	floor?: unknown;
}
