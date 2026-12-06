// @harness-uid u_kw7hf3onif
import type { Elements, RenderedItem } from './designCropCandidates.types';
import type { PlannedLayout } from './layoutParts.types';
import type { RepoModuleCatalog } from './moduleCatalog.types';
import type { SharedPart } from './settleSharedParts.types';

/** One bounded structural region of the primary design inventory for per-region planning calls. */
export interface ElementRegion {
	index: number;
	label: string;
	elements: Elements;
	inventory: string;
}

export interface ElementTree {
	byId: Map<string, RenderedItem>;
	children: Map<string, RenderedItem[]>;
	roots: RenderedItem[];
}

export interface RawSlice {
	label: string;
	ancestors: RenderedItem[];
	items: RenderedItem[];
}

export interface VisionRowShape {
	picture: { width: number; height: number };
	name: string;
	description: string;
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

export interface SplitDataDiscoveryContext {
	name: string;
	guidance: string;
	outline: string;
	regions: ElementRegion[];
	alternates: string;
	feedback?: string;
}

export interface SplitDataContext extends SplitDataDiscoveryContext {
	repoModules: RepoModuleCatalog;
}

export interface SplitMainContext {
	name: string;
	layouts: PlannedLayout[];
	guidance: string;
	outline: string;
	regions: ElementRegion[];
	dataNames: string[];
	feedback?: string;
}

export interface SplitSharedContext {
	regions: ElementRegion[];
	owners: string[];
	layouts: PlannedLayout[];
	guidance: string;
	known: string[];
	feedback?: string;
}
