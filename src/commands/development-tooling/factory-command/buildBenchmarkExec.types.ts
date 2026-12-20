// @harness-uid u_kw7hf3onif
export type IsolatedCliExecutor = (opts: {
	cwd: string;
	cliEntry: string;
	args: string[];
	env: Record<string, string | undefined>;
}) => Promise<void>;
