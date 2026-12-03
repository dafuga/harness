// @harness-uid u_kw7hf3onif
import type { z } from 'zod';
import type { Page } from '@playwright/test';
import type { referenceArtboard } from './designReferenceArtboards';
import type { ReferenceLayout } from './designReferenceArtboards.types';

/** What one model call makes: the content inventory, or the artboard of one layout. */
export type ReferenceStage = ReferenceLayout | 'content';

/** A model rung a reference drawing may start from. */
export type ReferenceRung = 'haiku' | 'sonnet' | 'opus';

/** One artboard a model drew. */
export type DrawnArtboard = z.output<typeof referenceArtboard>;

/** A measured check of the artboard an attempt drew; it throws what the next try must correct. */
export type DrawCheck = (drawn: DrawnArtboard, attempt: number) => void | Promise<void>;

/** A measure of the rendered artboard and its picture: what is unlike its source, if anything. */
export type PictureCheck = (page: Page, picture: Buffer) => Promise<string | undefined>;

/** One model call: what ran, what it cost and why it did not pass. */
export interface DrawAttempt {
	stage: ReferenceStage;
	/** The call's number within its stage, counted over every model. */
	attempt: number;
	/** Which try on this model the call was: a failed first try is followed by a second. */
	try: number;
	model: string;
	effort: string;
	/** From the request to the end of the call, the wait for a resource reservation included. */
	minutes: number;
	/** The wait for a resource reservation before the model started; absent when it never did. */
	queuedMinutes?: number;
	/** Zero when the call stopped before the provider reported a cost. */
	costUsd: number;
	outcome: 'passed' | 'check failed' | 'call failed' | 'not started';
	reason?: string;
	usage?: unknown;
}

/** Where one call stands: its model, its number within the stage and its try on that model. */
export interface DrawTry {
	rung: ReferenceRung;
	attempt: number;
	try: number;
}

/** The run a page's layouts are drawn in: its budget, first model and receipts so far. */
export interface DrawSession {
	cwd: string;
	run: string;
	budget: number;
	model?: string;
	attempts: DrawAttempt[];
	/** Stands in for the provider call when recorded answers are replayed in mock mode. */
	call?: (cwd: string, request: { prompt: string }) => Promise<DesignAnswer>;
}

/** What a design call returns that a drawing reads. */
export interface DesignAnswer {
	costUsd: number;
	data: unknown;
	usage?: unknown;
}

/** One structured answer to ask for: a layout drawn from pictures, or a content inventory. */
export interface DrawStep<T = DrawnArtboard> {
	stage: ReferenceStage;
	prompt: string;
	images: Buffer[];
	schema: z.ZodType<T>;
}
