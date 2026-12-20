// @harness-uid u_xvkvfukw3p
// @harness-uid u_relayhealth2
/** One reverse-forward relay LaunchAgent on the hub computer. */
export interface TrackerRelayConfig {
	/** Spoke computer behind the forward, used in alerts. */
	node: string;
	/** launchd label of the relay on this computer. */
	label: string;
	/** ssh config file and host alias that reach the spoke computer. */
	sshConfig: string;
	host: string;
	/** Loopback port the relay listens on at the spoke (the forwarded hub). */
	port: number;
}

export interface TrackerRelayPort {
	/** True when the hub answers through the forward as seen from the spoke computer. */
	probe(relay: TrackerRelayConfig, signal: AbortSignal): Promise<boolean>;
	/** Clears a stale remote listener, then restarts the relay LaunchAgent. */
	restart(relay: TrackerRelayConfig, signal: AbortSignal): Promise<void>;
}

export type TrackerRelayRun = (
	file: string,
	args: readonly string[],
	signal: AbortSignal
) => Promise<{ stdout: string }>;

export interface RelayState {
	failures: number;
	downSince: number | null;
	lastRestartAt: number | null;
	restarts: number;
}
