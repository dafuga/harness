// @harness-uid u_kw7hf3onif
import type { Browser } from '@playwright/test';
import type { ArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import type { ReferenceLayout, ReferencePicture } from './designReferenceArtboards.types';
import type { DrawnArtboard, DrawSession } from './designReferenceDrawing.types';
import type { SharedHubShell } from './designSharedShell.types';

/** The artboards drawn so far, one per layout, each at the size it was drawn for. */
export type Drawn = Partial<Record<ReferenceLayout, DrawnArtboard & { size: ArtboardSize }>>;

/** The run and the browser every model call and measured check of a drawing shares. */
export interface DrawTools {
	session: DrawSession;
	browser: Browser;
}

/** One layout to draw: what is asked, the reference pictures and what to correct. */
export interface LayoutAsk {
	root: string;
	target: string;
	layout: ReferenceLayout;
	pictures: ReferencePicture[];
	brief: string;
	/** Whether the drawing must measure like the picture that shows its layout. */
	compare: boolean;
	fix?: string;
	existingHtml?: string;
	reworkFeedback?: string;
	model?: string;
	sharedShell?: SharedHubShell;
}
