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
	signal: AbortSignal;
	/** How the caller learns that the call is admitted to run, and how long it may wait for that. */
	admission?: TaskRunInput['admission'];
};
