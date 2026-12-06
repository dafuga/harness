// @harness-uid u_gop636dbcf

export { TaskWorkerInterruptedError } from './TaskWorkerInterruptedError';

export interface WorkerFlags {
	worker: string;
	tracker?: string;
	modules?: string;
	once?: boolean;
	watch?: boolean;
	concurrency?: string;
	pruneWorktree?: boolean;
	allowTaskChecks?: boolean;
	json?: boolean;
}

export interface WorkerPoolOptions {
	worker: string;
	modules?: string[];
	watch: boolean;
	concurrency: number;
	idleWaitMs?: number;
	signal: AbortSignal;
	runOnce: (
		workerId: string,
		modules: string[] | undefined,
		signal: AbortSignal
	) => Promise<{ status: string }>;
	onResult: (result: { status: string }) => void;
}
