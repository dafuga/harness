// @harness-uid u_4rnjtzp6cn
import type { TrackerDispatchRepository } from '../../repositories/projects-sessions/TrackerDispatchRepository';
import type { TrackerDispatcherService } from '../agents-providers/TrackerDispatcherService';
import type { TrackerDispatchSchedulerOptions } from './TrackerDispatchSchedulerService.types';
import type { TrackerDispatchFailures } from './trackerDispatchFailures';

export interface TrackerDispatchReconciliation {
	repository: TrackerDispatchRepository;
	dispatcher: TrackerDispatcherService;
	options: TrackerDispatchSchedulerOptions;
	waits: Map<string, { token: string; reason: string }>;
	failures: TrackerDispatchFailures;
}
