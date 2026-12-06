// @harness-uid u_kw7hf3onif
import type { ArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';

/** One approved picture a page design is drawn from. */
export interface ReferencePicture {
	path: string;
	bytes: Buffer;
	sha256: string;
	width: number;
	height: number;
}

/** Each layout is drawn by its own model call, so one long answer never holds both. */
export type ReferenceLayout = 'desktop' | 'tablet' | 'phone';

/** What one layout is asked for: its size, the request, and its picture's measured colours. */
export interface ReferenceAsk {
	layout: ReferenceLayout;
	size: ArtboardSize;
	fills?: string[];
	brief?: string;
	written?: string;
}
