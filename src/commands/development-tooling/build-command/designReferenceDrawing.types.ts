// @harness-uid u_kw7hf3onif
import type { z } from 'zod';
import type { Page } from '@playwright/test';
import type { referenceArtboard } from './designReferenceArtboards';
import type { ReferenceLayout } from './designReferenceArtboards.types';

/** What one model call makes: the artboard of one layout, or the review of the renders. */
export type ReferenceStage = ReferenceLayout | 'review';

/** A model rung a reference drawing uses (always Haiku max). */
export type ReferenceRung = 'haiku';

/** One artboard a model drew. */
export type DrawnArtboard = z.output<typeof referenceArtboard>;

/** A measured check of the artboard an attempt drew; it throws what the next rung must correct. */
export type DrawCheck = (drawn: DrawnArtboard, attempt: number) => void | Promise<void>;

/** A measure of the rendered artboard and its picture: what is unlike its source, if anything. */
export type PictureCheck = (page: Page, picture: Buffer) => Promise<string | undefined>;

/** One model call: what ran, what it cost and why it did not pass. */
export interface DrawAttempt {
	stage: ReferenceStage;
	/** Optional sub-part label when a layout or review stage is split into per-section calls. */
	part?: string;
	attempt: number;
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

/** The run a page's layouts are drawn in: its budget, first model and receipts so far. */
export interface DrawSession {
	cwd: string;
	run: string;
	budget: number;
	model?: string;
	attempts: DrawAttempt[];
	/** Stands in for the provider call when recorded answers are replayed in mock mode. */
	call?: (cwd: string, request: { prompt: string }) => Promise<DesignAnswer>;
	/** Overrides automatic per-section splitting (defaults to true on real model runs). */
	splitSections?: boolean;
	/** Runs independent section, viewport and per-board review calls in bounded parallel waves. */
	parallelCalls?: boolean;
}

export interface SessionGate {
	active: number;
	waiters: (() => void)[];
}

/** What a design call returns that a drawing reads. */
export interface DesignAnswer {
	costUsd: number;
	data: unknown;
	usage?: unknown;
}

/** One structured answer to ask for: a drawn layout, or what a review of the renders found. */
export interface DrawStep<T = DrawnArtboard> {
	stage: ReferenceStage;
	part?: string;
	model?: string;
	prompt: string;
	images: Buffer[];
	schema: z.ZodType<T>;
}
