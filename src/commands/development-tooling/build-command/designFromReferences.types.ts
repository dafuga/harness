// @harness-uid u_kw7hf3onif
import type { ArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import type { ReferenceLayout } from './designReferenceArtboards.types';
import type { DrawAttempt, DrawnArtboard } from './designReferenceDrawing.types';

/** The artboards drawn so far, one per layout, each at the size it was drawn for. */
export type Drawn = Partial<Record<ReferenceLayout, DrawnArtboard & { size: ArtboardSize }>>;

/** What a reference drawing produced, what it cost and where to review it. */
export interface DrawnDesign {
	mode: 'design';
	status: 'review';
	page: string;
	canvas: string;
	artboards: { name: string; title: string; path: string }[];
	pictures: string[];
	references: { path: string; sha256: string }[];
	attempts: DrawAttempt[];
	costUsd: number;
	minutes: number;
	run: string;
}
