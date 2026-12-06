// @harness-uid u_ucbos7kmyv
export type HostCommandOptions = Partial<{
	input: string;
	environment: Record<string, string>;
	maxBuffer: number;
	timeoutMs: number;
}>;
