import type { TrackerHubSqlStore } from '../../src/lib/projects-sessions/store/TrackerHubSqlStore';
import type {
	MockTimerSinks,
	TimerJobName,
	TrackerHubTimerDispatcher,
	TrackerJobFenceStore
} from '../../src/lib/projects-sessions/timers';

export interface TimerTestFixture {
	readonly storage: DurableObjectStorage;
	readonly hubStore: TrackerHubSqlStore;
	readonly fence: TrackerJobFenceStore;
	readonly sinks: MockTimerSinks;
	readonly dispatcher: TrackerHubTimerDispatcher;
	now(): number;
	setNow(ms: number): void;
	advance(ms: number): void;
	alarmAt(): number | null;
	pushOp(itemId: string, fields: Record<string, unknown>, node?: string): void;
	readItemState(itemId: string): Record<string, unknown> | undefined;
	enableWorkerJobs(jobs?: readonly TimerJobName[]): void;
	restartDispatcher(): void;
	close(): void;
}

export interface FixtureMutable {
	currentNow: number;
	opCounter: number;
	hubStore: TrackerHubSqlStore;
	fence: TrackerJobFenceStore;
	dispatcher: TrackerHubTimerDispatcher;
}
