// @harness-uid u_kw7hf3onif
import type { z } from 'zod';
import type { stageSession } from './designPlanProposal';
import type { referenceArtboard } from './designReferenceArtboards';
import type { ReferenceLayout } from './designReferenceArtboards.types';

/** The artboards drawn so far, one per layout. */
export type Drawn = Partial<Record<ReferenceLayout, z.output<typeof referenceArtboard>>>;

/** What a reference drawing produced, what it cost and where to review it. */
export interface DrawnDesign {
	mode: 'design';
	status: 'review';
	page: string;
	canvas: string;
	artboards: { name: string; title: string; path: string }[];
	pictures: string[];
	references: { path: string; sha256: string }[];
	attempts: ReturnType<typeof stageSession>['attempts'];
	costUsd: number;
	minutes: number;
	run: string;
}
