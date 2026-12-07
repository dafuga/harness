// @harness-uid u_kw7hf3onif
import type { DesignPublisher } from './designCanvasPublish.types';
import type { DrawRounds } from './designDrawRounds.types';
import type { DrawAttempt, DrawSession } from './designReferenceDrawing.types';
import type { DesignTrackerCall } from './designReviewPost.types';
import type { CheckRound } from './designSelfCheck.types';

export interface PageDrawOptions {
	goal?: string;
	from?: string;
	budgetUsd?: string;
	model?: string;
	/** Pictures the design is drawn from. */
	reference?: string[];
	/** Draw an approved page again; its approved artboards are the references. */
	redraw?: boolean;
	/** Re-render only the shared layout shell around existing page artboards without redrawing content. */
	shellOnly?: boolean;
	/** Review comments fed back into design rework. */
	feedback?: string;
	/** False when `--no-publish` skips remote branch push and tracker review/artifact writes. */
	publish?: boolean;
}

export interface DesignRework {
	item?: string;
	canvas?: string;
	previousCommit?: string;
	feedback: string;
}

/** What a drawing reaches outside itself: the model, the tracker and where the canvas goes. */
export interface DrawAdapters {
	/** Stands in for the provider call; the live drawing leaves it out. */
	model?: DrawSession['call'];
	call: DesignTrackerCall;
	publisher: DesignPublisher;
	/** False when stand-in drawings cannot be measured against their reference pictures. */
	compareReferences?: boolean;
	/** Says that nothing here is real. */
	mock?: string;
}

export interface PageRun {
	root: string;
	name: string;
	canvas: string;
	options: PageDrawOptions;
	adapters: DrawAdapters;
	session: DrawSession;
	rework?: DesignRework;
}

export interface DrawnPage extends DrawRounds {
	costUsd: number;
}

export interface DrawnBoard {
	name: string;
	title: string;
	size: string;
	path: string;
}

/** What an unattended drawing made, checked, spent and asked. */
export interface PageDesignReceipt {
	mode: 'design';
	mock?: string;
	status: 'review' | 'blocked';
	page: string;
	canvas: string;
	run: string;
	budgetUsd: number;
	costUsd: number;
	attempts: DrawAttempt[];
	references: { path: string; sha256: string }[];
	artboards: DrawnBoard[];
	pictures: string[];
	sheet?: string;
	checks: CheckRound[];
	fixRounds: number;
	reason?: string;
	review?: { item: string; question: string; design: string; artifact: unknown };
	failure?: { item: string; title: string; question?: string };
	/** In mock mode, every tracker command that would have run. */
	tracker?: string[][];
}
