// @harness-uid u_kw7hf3onif
import type { Elements } from './designCropCandidates.types';
import type { Picture } from './part-tester/partPicture.types';

export interface SheetCropPlan {
	main: { name?: string; image?: string }[];
	shared: { name?: string; image?: string; usedBy?: string[]; designMatch?: string | null }[];
	layout?: { name?: string; image?: string }[];
}

export type SheetDuplicateFinding = {
	category: 'duplicate-crop';
	parts: string[];
	reason: string;
};

export interface CropEntry {
	name: string;
	image: string;
	sha256: string;
	pic?: Picture;
}

export interface RunElementTree {
	elements: Elements;
	knownIds: Set<string>;
	vis: Map<string, string[]>;
}
