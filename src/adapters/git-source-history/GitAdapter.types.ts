// @harness-uid u_pghy4246hw
export interface GitRunOptions {
	input?: string | Buffer;
	env?: Record<string, string>;
	timeoutMs?: number;
	maxBuffer?: number;
	signal?: AbortSignal;
}

export { GitCommandError } from './GitCommandError';
