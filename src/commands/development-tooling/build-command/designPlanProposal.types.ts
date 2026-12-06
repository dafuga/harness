// @harness-uid u_kw7hf3onif
import type { z } from 'zod';
import type { stageSession } from './designPlanProposal';

export interface ProposalInput {
	name: string;
	cwd: string;
	budget: number;
	verbose?: boolean;
	/** MOCK mode: the recorded plan run whose replies are replayed instead of calling a model. */
	replies?: string;
	/** Review comments fed back into plan rework. */
	feedback?: string;
}

export type Receipt = {
	stage: string;
	attempt: number;
	try: number;
	routingRow: string;
	model: string;
	effort: string;
	minutes: number;
	queuedMinutes?: number;
	costUsd: number;
	usage?: unknown;
};

export type Session = ReturnType<typeof stageSession>;

export type Step<T extends z.ZodType> = {
	stage: string;
	schema: T;
	prompt: string;
	images: Buffer[];
	rung?: number;
};
