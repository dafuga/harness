// @harness-uid u_rw64iex44n
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import type { ResourceRequest } from '../../../core/execution-runtimes/resourceTypes';

export type TaskChild = ChildProcessWithoutNullStreams;
export { TaskOutputOverflowError } from './TaskOutputOverflowError';

/**
 * What a task asks the host queue for when it is not a worker with tools, which holds a core
 * and 2 GiB as coding work: a smaller reservation, or a place ahead of coding work.
 */
export type TaskReservation = Partial<Pick<ResourceRequest, 'priority' | 'cpus' | 'memoryMiB'>>;
