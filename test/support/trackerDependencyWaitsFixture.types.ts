import type { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import type { TrackerWatchdogAlert } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdog.types';

export interface WaitItem {
	status?: string;
	blocked_on?: string;
	auto?: string | null;
	notes_log: { text: string }[];
	[key: string]: unknown;
}

export interface WaitWorld {
	store: TrackerPersistenceService;
	advance: (elapsed: number) => void;
	now: () => number;
	iso: (at: number) => string;
	act: (id: string, verb: string, body?: object) => Promise<WaitItem>;
	blockOn: (
		id: string,
		ref: string,
		opts?: { reason?: string; recheck?: string; note?: string }
	) => Promise<WaitItem>;
	get: (id: string) => Promise<WaitItem>;
	alertsFor: (id: string, kind: string) => TrackerWatchdogAlert[];
	stall: (id: string, kind: string, reason: string, identity: string) => void;
	childrenOf: (id: string) => Promise<unknown[]>;
}

export interface SeedRun {
	node?: string;
	id: number;
	itemId: string;
	state: string;
	outcome?: string | null;
	failureReason?: string | null;
	queuedAt: number;
	startedAt: number;
	endedAt?: number | null;
}
