// @harness-uid u_bl6xl2h4a3
import type { TrackerDependencyWaitItem } from './trackerDependencyWaits.types';

export interface LandingWait extends TrackerDependencyWaitItem {
	blocked_reason: string;
	computer: string | null;
	generation: string;
}

export interface LandingReceipt {
	snapshot: string;
	deadline: number;
	escalated: boolean;
	reference: string;
}
