// @harness-uid u_kw7hf3onif
import type { z } from 'zod';

/** One structured answer to ask a model for, and how its call is named in the progress log. */
export interface CallRequest {
	/** What the progress line says is running, such as "Design model: desktop". */
	label: string;
	prompt: string;
	images: Buffer[];
	schema: z.ZodType;
}

/** What one model call took, whatever it was asked: a drawing, an inventory or a review. */
export interface MeasuredCall {
	model: string;
	effort: string;
	/** From the request to the end of the call, the wait for a resource reservation included. */
	minutes: number;
	/** The wait for a resource reservation before the model started; absent when it never did. */
	queuedMinutes?: number;
	/** Zero when the call stopped before the provider reported a cost. */
	costUsd: number;
	/** `not started`: the call ended before the model held a resource reservation. */
	outcome: 'passed' | 'call failed' | 'not started';
	/** Why the call did not return an answer. */
	reason?: string;
	usage?: unknown;
}
