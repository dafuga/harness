// @harness-uid u_kw7hf3onif
import type { stageSession } from './designPlanProposal';
import type { Elements } from './designCropCandidates.types';
import type { DesignPicture } from './designPlanPictures';
import type { PlannedLayout } from './layoutParts.types';
import type { RepoModuleCatalog } from './moduleCatalog.types';
import type { ElementRegion } from './planStageSplit.types';
import type { SharedLibraryEntry } from './sharedLibraryCatalog.types';

export type Session = ReturnType<typeof stageSession>;

export type BoardDesign = {
	picture: DesignPicture;
	elements: Elements;
	layouts?: PlannedLayout[];
	repoModules?: RepoModuleCatalog;
	sharedLibrary?: SharedLibraryEntry[];
};

export interface StageContext {
	name: string;
	layouts: PlannedLayout[];
	guidance: string;
	inventory: string;
	sectionInventory: string;
	outline: string;
	regions: ElementRegion[];
	alternates: string;
	repoModules: RepoModuleCatalog;
	feedback?: string;
}
