// @harness-uid u_jlxipksoht
export interface RunWavesSettings {
	atOnce: number;
	/** After a failure: start nothing new at all, or still finish the wave. */
	onFailure: 'stop-now' | 'finish-wave';
	/** How long to wait for a free slot while nothing runs. */
	waitForSlotsMs: number;
}

export interface WaveRunContext {
	/** Outputs of the items that passed in earlier waves, by id. */
	upstream: Readonly<Record<string, unknown>>;
	signal?: AbortSignal;
}

export interface WaveRunReply {
	status: 'passed' | 'failed';
	output?: unknown;
	reason?: string;
}

export interface WaveResult {
	id: string;
	status: 'passed' | 'failed';
	wave: number;
	reason?: string;
	startedAt: number;
	finishedAt: number;
}

export interface RunWavesInput {
	waves: readonly (readonly string[])[];
	run: (id: string, context: WaveRunContext) => Promise<WaveRunReply>;
	/** Awaited before an item counts as finished. */
	save: (record: WaveResult & { output?: unknown }) => void | Promise<void>;
	/** How many items may run at once now, those already running included. */
	slots: () => number;
	signal?: AbortSignal;
	/** Replaces the clock in tests. */
	wait?: (ms: number) => Promise<unknown>;
}

export type WaveStop = 'failure' | 'no-slots' | 'cancelled' | 'save-failed';

export interface WavesOutcome {
	results: WaveResult[];
	notStarted: string[];
	stoppedBy?: WaveStop;
}

/** One run in progress. */
export interface WaveLine extends RunWavesInput {
	settings: RunWavesSettings;
	results: Map<string, WaveResult>;
	outputs: Record<string, unknown>;
	wait: (ms: number) => Promise<unknown>;
	stop?: WaveStop;
}
