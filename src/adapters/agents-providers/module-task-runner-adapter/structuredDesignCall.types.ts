// @harness-uid u_rw64iex44n
import type { z } from 'zod';
import type { ResourceRequest } from '../../../core/execution-runtimes/resourceTypes';

export type DesignCall = {
	cli?: 'claude' | 'codex' | 'gemini';
	model: string;
	effort: string;
	budget: number;
	prompt: string;
	images?: Buffer[];
	schema: z.ZodType;
	/** Stops the call from outside, also while it waits for a resource reservation. */
	signal?: AbortSignal;
	/** The longest the model may run. The wait for a resource reservation is not counted. */
	limitMs?: number;
	/** Told once the call holds its reservation, with the milliseconds it waited for it. */
	onAdmitted?: (queuedMs: number) => void;
	/** How long the call may wait for a resource reservation before failing. */
	waitTimeoutMs?: number;
	/** Where the call waits in the host queue: ahead of coding work for a tester's verdict. */
	priority?: ResourceRequest['priority'];
};
