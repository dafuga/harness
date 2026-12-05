// @harness-uid u_rw64iex44n
import type { z } from 'zod';

export type DesignCall = {
	model: string;
	effort: string;
	budget: number;
	prompt: string;
	images?: Buffer[];
	schema: z.ZodType;
	signal: AbortSignal;
};
