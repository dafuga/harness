// @harness-uid u_kw7hf3onif
import type { ReferenceLayout, ReferencePicture } from './designReferenceArtboards.types';
import type { DesignRework, PageDrawOptions } from './designPageDraw.types';
import type { DesignTrackerCall } from './designReviewPost.types';
import type { SharedHubShell } from './designSharedShell.types';

export interface SourceAsk {
	root: string;
	name: string;
	options: PageDrawOptions;
	call: DesignTrackerCall;
	rework?: DesignRework;
}

export interface DrawSources {
	brief: string;
	pictures: ReferencePicture[];
	reworkHtml?: Partial<Record<ReferenceLayout, string>>;
	reworkFeedback?: string;
	hasRework?: boolean;
	fromApprovedRedraw?: boolean;
	sharedShell?: SharedHubShell;
}
