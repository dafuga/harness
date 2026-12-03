// @harness-uid u_rw64iex44n
import type { z } from 'zod';
import type { TaskRunInput } from '../../../repositories/agents-providers/ModuleTaskRepository.types';

export type DesignCall = {
	model: string;
	effort: string;
	budget: number;
	prompt: string;
	images?: Buffer[];
	schema: z.ZodType;
	/** Stops the call from outside, also while it waits for a resource reservation. */
	signal?: AbortSignal;
	/** How the caller learns that the call is admitted to run, and how long it may wait for that. */
	admission?: TaskRunInput['admission'];
	/** The longest the model may run. The wait for a resource reservation is not counted. */
	limitMs?: number;
	/** Told once the call holds its reservation, with the milliseconds it waited for it. */
	onAdmitted?: (queuedMs: number) => void;
};
