// @harness-uid u_kw7hf3onif
import type { Elements } from './designCropCandidates.types';
import type { SharedPart } from './settleSharedParts.types';

/** One bounded structural region of the primary design inventory for per-region planning calls. */
export interface ElementRegion {
	index: number;
	label: string;
	elements: Elements;
	inventory: string;
}

export interface DataNeed {
	name: string;
	description: string;
	usedBy: string[];
}

export interface DataModule extends DataNeed {
	repoPath?: string;
	status?: 'exists' | 'new' | 'changes';
}

export interface MainSection {
	name: string;
	description: string;
}

export type SharedComponent = SharedPart;
