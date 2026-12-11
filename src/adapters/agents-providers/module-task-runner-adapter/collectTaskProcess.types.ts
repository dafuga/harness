// @harness-uid u_rw64iex44n
import type { Interface } from 'node:readline';
import type { TaskProcessResult } from '../ModuleTaskRunnerAdapter.types';
import type { ProviderSessionAdapter } from '../ProviderSessionAdapter';
import type { ProviderRequestGate } from './ProviderRequestGate';

export interface CollectTaskOptions {
	gate?: ProviderRequestGate;
	/** How long the output may stay open after the child exited or the turn was aborted. */
	closeGraceMs?: number;
	/** How long a Claude worker may stay open after its `result` event before it is ended. */
	resultGraceMs?: number;
}

/** What one collected task process settles with: its monitor, output and both grace periods. */
export interface TaskSettlement {
	controller: { close(): TaskProcessResult['stop'] };
	lines: Interface;
	meter: ProviderSessionAdapter;
	output: { text(): string; overflow(): boolean };
	/** How long the CLI had printed nothing when the turn was stopped from outside, if it was. */
	quiet: { ms(): number | undefined; clear(): void };
	gate?: ProviderRequestGate;
	closeGraceMs: number;
	resultGraceMs: number;
}
