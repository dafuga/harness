// @harness-uid u_kw7hf3onif
import type { ReferencePicture } from './designReferenceArtboards.types';
import type { PageDrawOptions } from './designPageDraw.types';
import type { DesignTrackerCall } from './designReviewPost.types';

export interface SourceAsk {
	root: string;
	name: string;
	options: PageDrawOptions;
	call: DesignTrackerCall;
}

export interface DrawSources {
	brief: string;
	pictures: ReferencePicture[];
}
