// @harness-uid u_bl6xl2h4a3
export type DockerDaemonProbeState = 'ok' | 'denied' | 'unreachable' | 'client-missing';

export interface DockerDaemonProbeResult {
	readonly state: DockerDaemonProbeState;
	/** Worker account the probe ran as; never elevated. */
	readonly user: string;
	/** Configured Docker context label (`current` when the worker's own context applies). */
	readonly context: string;
	readonly detail?: string;
}

export type DockerDaemonExec = (input: {
	readonly executable: string;
	readonly args: readonly string[];
	readonly env: Readonly<Record<string, string | undefined>>;
	readonly timeoutMs: number;
}) => Promise<string> | string;

export interface CachedDockerDaemonProbe {
	read(): DockerDaemonProbeResult;
	refresh(): Promise<void>;
}

export interface DockerDaemonProbeOptions {
	readonly executable?: string;
	readonly context?: string;
	readonly user?: string;
	readonly timeoutMs?: number;
	readonly env?: Readonly<Record<string, string | undefined>>;
	readonly exec?: DockerDaemonExec;
}
