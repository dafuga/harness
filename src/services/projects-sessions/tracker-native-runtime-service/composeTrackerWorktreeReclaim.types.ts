// @harness-uid u_litwjr3m2r
import type { TrackerPersistenceService } from '../TrackerPersistenceService';

export interface TrackerWorktreeSweep {
	store: TrackerPersistenceService;
	now: () => number;
	stateDirectory: string;
	tmux: string;
	graceHours: number;
	repositories: string[];
	/** The attempt inspected last. */
	cursor: string;
}
