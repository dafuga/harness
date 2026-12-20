export type SyncRunner = (cwd: string) => {
	status: number | null;
	stderr?: string;
	stdout?: string;
	error?: Error;
};
