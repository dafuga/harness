// @harness-uid u_artw43r5uj
/** A long-running channel worker; it resolves true when it did work and should run again at once. */
export type AgentChannelWorker = (signal: AbortSignal) => Promise<boolean> | Promise<void>;
