// @harness-uid u_bl6xl2h4a3
import type { z } from 'zod';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { trackerWatchdogAlerts } from './trackerHostWatchdogSchema';
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';

export type TrackerWatchdogAlerts = z.infer<typeof trackerWatchdogAlerts>;
export type TrackerWatchdogAlert = TrackerWatchdogAlerts[string];

export type InspectWatchdogContext = {
	store: TrackerPersistenceService;
	items: TrackerItemReadRepository;
	driver: TrackerWatchdogPort;
};

export type InspectWatchdogOptions = {
	readItems: (extraIds?: Iterable<string>) => readonly TrackerItem[];
	now: () => number;
	automaticEnabled?(): boolean;
	autolaunchPaused?(): boolean;
	slotCap?: number | null;
};
