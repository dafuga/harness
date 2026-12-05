// @harness-uid u_3hhjnomwqc
import type { ModuleTaskQueue } from '../ModuleTaskRepository.types';

export type QueueGuard = (
	root: string,
	before: { commit?: string; data: ModuleTaskQueue },
	after: ModuleTaskQueue
) => Promise<void>;
