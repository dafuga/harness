// @harness-uid u_bl6xl2h4a3
import type { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerSequencedOperation } from '../../../repositories/projects-sessions/TrackerOperationRepository.types';
import type { TrackerLocalApiOptions } from '../TrackerLocalApiService.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { CheckHandoffInfo } from './trackerCheckHandoffs.types';

export type TrackerRetroLaunch = Pick<TrackerLocalApiOptions, 'planLaunch' | 'validateModel'>;

export interface TrackerStallEvent {
	kind: 'blocked' | 'failed' | 'abandoned' | 'timed_out' | 'idle' | 'overdue';
	reason: string;
	identity: string;
}

export interface StallReportContext {
	store: TrackerPersistenceService;
	items: TrackerItemReadRepository;
	launch: TrackerRetroLaunch;
	op: TrackerSequencedOperation;
	parent: TrackerItem;
	event: TrackerStallEvent;
	now: number;
	cause: string;
	receipt: string;
	summary: string;
	note: string;
	reason: string;
	handoffInfo: CheckHandoffInfo | undefined;
}
