// @harness-uid u_4y4hyawg6f
import type { OwnerHomeSnapshot } from '../../lib/projects-sessions/hub-home/hubHome.types';

export interface HomeSnapshotCache {
	account: string;
	at: number;
	snapshot: OwnerHomeSnapshot;
	controlled: string[];
}
