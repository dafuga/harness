// @harness-uid u_h2cj5iwl23
import type { z } from 'zod';

/** One short model call. `step` names the piece, for receipts. */
export type StepAsk = (request: {
	step: string;
	attempt: number;
	prompt: string;
	schema: z.ZodType;
}) => Promise<unknown>;

/** Ask for one piece; a missing or malformed reply becomes a diagnostic for the next attempt. */
export async function askStep<T extends z.ZodType>(
	ask: StepAsk,
	signal: AbortSignal,
	request: { step: string; attempt: number; prompt: string },
	schema: T
): Promise<{ data: z.infer<T> } | { problem: string }> {
	try {
		return { data: schema.parse(await ask({ ...request, schema })) };
	} catch (error) {
		signal.throwIfAborted();
		const reason = error instanceof Error ? error.message.slice(0, 300) : 'unknown';
		return { problem: 'The reply did not contain the requested code (' + reason + ').' };
	}
}
