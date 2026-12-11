// @harness-uid u_yj3kw735vq
export interface WorkerRequest {
	root: string;
	/** The tester entry script; the worker is that script started with `flag`. */
	entry: string;
	flag: string;
	/** Written to the worker's stdin. */
	input: string;
	timeoutMs: number;
	/**
	 * When set, the worker first has `ms` to write `mark`; `timeoutMs` is counted from that moment.
	 * Use it for a worker that must start a server before the timed work begins.
	 */
	loading?: { ms: number; mark: string };
	directory?: string;
	keepStderr?: boolean;
}

export interface WorkerExit {
	code: number | null;
	output: string;
	errors: string;
}
