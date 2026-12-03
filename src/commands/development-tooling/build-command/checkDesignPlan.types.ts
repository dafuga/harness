// @harness-uid u_kw7hf3onif
import type { DesignPicture } from './designPlanPictures';
import type { ExistingLayout, LayoutRole } from './layoutParts.types';

export type LayoutCheckRow = {
	id: string;
	layoutRole: LayoutRole;
	name: string;
	image: string;
	decision: string;
	designMatch: string | null;
	elementId?: string;
	backdrop?: boolean;
};

export type CheckInput = {
	pictures: Omit<DesignPicture, 'bytes'>[];
	layout?: LayoutCheckRow[];
	existingLayouts?: ExistingLayout[];
	hasRepoModules?: boolean;
	main: { name?: string; image: string }[];
	shared: {
		name?: string;
		image: string;
		decision: string;
		designMatch: string | null;
		usedBy?: string[];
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
