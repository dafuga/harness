// @harness-uid u_kw7hf3onif
import type { stageSession } from './designPlanProposal';
import type { Elements } from './designCropCandidates.types';
import type { DesignPicture } from './designPlanPictures';
import type { PlannedLayout } from './layoutParts.types';
import type { RepoModuleCatalog } from './moduleCatalog.types';

export type Session = ReturnType<typeof stageSession>;

export type BoardDesign = {
	picture: DesignPicture;
	elements: Elements;
	layouts?: PlannedLayout[];
	repoModules?: RepoModuleCatalog;
	existingPrimitives?: string[];
};
