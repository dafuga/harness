import type { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import type { TrackerWatchdogAlert } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdog.types';

export interface BacklogWorld {
	store: TrackerPersistenceService;
	/** Change an item at a moment, with that moment as the change's clock. */
	change(id: string, at: number, fields: Record<string, string | number | null>): void;
	run(id: string, startedAt: number, endedAt: number | null): void;
	raise(id: string, reason: string, at: number, kind?: string): TrackerWatchdogAlert;
	/** A pane that takes one alert a message, as the real 450-byte composer does. */
	channel(): {
		sent: TrackerWatchdogAlert[];
		inbox(): string[];
		tick(at: number): Promise<void>;
	};
}
