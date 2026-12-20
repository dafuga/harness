import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { DetachedCheckRecord } from '../tracker-native-runtime-service/trackerDetachedChecks.types';
import type { DetachedCheckInspection, DetachedCheckPort } from './detachedCheck.types';

export interface SweepContext {
	at: number;
	signal?: AbortSignal;
}

export interface DecideContext {
	store: TrackerPersistenceService;
	record: DetachedCheckRecord;
	port: DetachedCheckPort;
	inspection: DetachedCheckInspection;
	at: number;
	pinned: string | null;
}
