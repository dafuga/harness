// @harness-uid u_zf6ykaroah
export interface WorkerRequest {
	root: string;
	/** The tester entry script; the worker is that script started with `flag`. */
	entry: string;
	flag: string;
	/** Written to the worker's stdin. */
	input: string;
	timeoutMs: number;
	directory?: string;
	keepStderr?: boolean;
}

export interface WorkerExit {
	code: number | null;
	output: string;
	errors: string;
}
