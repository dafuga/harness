// @harness-uid u_r7qgepnoax
export type RemoteCheckTarget = {
	id: string;
	head: string;
	tree: string;
	repoName: string;
	base?: string;
	session?: string;
	abandonSeconds?: number;
};

export type RemoteResult = {
	ok: boolean;
	timedOut?: boolean;
	disconnected?: boolean;
};

export type ReconnectOptions = {
	maxAttempts?: number;
	reconnectDelayMs?: number;
	maxReconnects?: number;
};

export type LandingOptions = ReconnectOptions & {
	checkTimeoutMs?: number;
	maxCheckAttempts?: number;
	/** Test seam: the gate this runner expects, e.g. a stale runner's retired entry point. */
	expectedCheck?: string;
	/** Test seam: installed runner revision when it cannot be read from the checkout. */
	runnerRevision?: string;
};

export type CommandResult =
	| { ok: true; stdout: string; timedOut?: boolean; disconnected?: boolean }
	| { ok: false; stdout: string; reason: string; timedOut: boolean; disconnected: boolean };

export type LandingCheckRunner = {
	signal: AbortSignal;
	cancel(invocation: { bin: string; args: string[] }): Promise<void>;
	command(bin: string, args: string[], timeout?: number): Promise<string>;
	tryCommand(bin: string, args: string[], timeout?: number): Promise<CommandResult>;
};
