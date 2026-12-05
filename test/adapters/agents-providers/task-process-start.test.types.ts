import type { TaskRunInput } from '../../../src/repositories/agents-providers/ModuleTaskRepository.types';

export interface LaunchEvent {
	state: 'waiting' | 'started' | 'stalled';
	launch: number;
	waitedMs: number;
	reason?: string;
}
export interface AdmitOptions {
	signal?: AbortSignal;
	waitTimeoutMs?: number;
	onWaiting?: (reason: string) => void;
}
/** Stands in for the CPU and memory queue (`resourceWork`), so no host load decides a test. */
export type Admit = (
	request: unknown,
	action: (resources: {
		env: Record<string, string | undefined>;
		track(pid: number): void;
	}) => Promise<unknown>,
	env: unknown,
	options: AdmitOptions
) => Promise<unknown>;
export type LaunchInput = TaskRunInput & { onLaunch?: (event: LaunchEvent) => void };
