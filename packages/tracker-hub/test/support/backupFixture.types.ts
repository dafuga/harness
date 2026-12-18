import type { TrackerHubSqlStore } from '../../src/lib/projects-sessions/store/TrackerHubSqlStore';

export interface DisposableHubFixture {
	readonly storage: DurableObjectStorage;
	readonly store: TrackerHubSqlStore;
	close(): void;
}
