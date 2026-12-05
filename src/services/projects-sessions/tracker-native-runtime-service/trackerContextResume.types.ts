// @harness-uid u_bl6xl2h4a3
import type { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';

export type TrackerResumeHost = {
	store: TrackerPersistenceService;
	driver: TrackerWatchdogPort;
	items: TrackerItemReadRepository;
	now: number;
};

/** Where one pane is between its saved hand-off and the resume prompt. */
export type TrackerPaneResume = {
	phase: 'clear' | 'resume';
	itemId: string;
	runId: number;
	tries: number;
	/** When the last command was typed. */
	at: number;
};
