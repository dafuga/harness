export interface Spec {
	binary: string;
	args: string[];
	cwd: string;
	env: Record<string, string | undefined>;
	relayPid: number;
	limitMiB: number;
}
