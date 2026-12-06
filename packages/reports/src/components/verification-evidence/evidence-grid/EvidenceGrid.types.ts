// @harness-uid u_ubshldh7p3
import type { Evidence } from '../../../models/reports-media/Report.types';

export type Media = '' | 'image' | 'audio' | 'video';

export interface EvidenceGridProps {
	items: Evidence[];
	assetBase: string;
	/** Keeps heading ids unique when a page shows a second gallery. */
	idPrefix?: string;
}
