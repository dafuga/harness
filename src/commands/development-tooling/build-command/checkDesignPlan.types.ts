// @harness-uid u_kw7hf3onif
import type { DesignPicture } from './designPlanPictures';
import type { CropRect } from './designCropCandidates.types';
import type { ExistingLayout, LayoutRole, LayoutSlot, ViewportSize } from './layoutParts.types';
import type { SharedLibraryEntry } from './sharedLibraryCatalog.types';

export type LayoutCheckRow = {
	id: string;
	layoutRole: LayoutRole;
	name: string;
	image: string;
	decision: string;
	designMatch: string | null;
	elementId?: string;
	rect?: CropRect;
	viewport?: ViewportSize;
	artboardIndex?: number;
	slot?: LayoutSlot | null;
	backdrop?: boolean;
};

export type CheckInput = {
	pictures: Omit<DesignPicture, 'bytes'>[];
	layout?: LayoutCheckRow[];
	existingLayouts?: ExistingLayout[];
	sharedLibrary?: SharedLibraryEntry[];
	hasRepoModules?: boolean;
	main: { name?: string; description?: string; image: string }[];
	shared: {
		name?: string;
		description?: string;
		image: string;
		decision: string;
		designMatch: string | null;
		usedBy?: string[];
		styleVariants?: { label?: string; elementId?: string }[];
	}[];
	data: unknown[];
	generation: { steps: { stage: string; costUsd: number }[]; costUsd: number };
};
export type Visual = {
	name: string;
	image: string;
	sha256: string;
	/** The rendered elements the crop was cut from, and whether each was cut on its own. */
	elementIds?: string[];
	separate?: boolean;
	backdrop?: boolean;
	verdict: string;
	model: string;
	reason: string;
};
