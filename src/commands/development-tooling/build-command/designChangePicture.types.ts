// @harness-uid u_kw7hf3onif
import type { ArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import type { ChangedRegion } from './designChange.types';

/** The two renderings of one artboard and what differs between them. */
export interface DiffShot {
	old: Buffer;
	drawn: Buffer;
	size: ArtboardSize;
	regions: ChangedRegion[];
	/** Marks every panel MOCK when no model drew the change. */
	mock: boolean;
}
