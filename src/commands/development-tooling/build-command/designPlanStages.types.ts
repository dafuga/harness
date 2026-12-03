// @harness-uid u_kw7hf3onif
import type { stageSession } from './designPlanProposal';
import type { Elements } from './designCropCandidates.types';
import type { DesignPicture } from './designPlanPictures';

export type Session = ReturnType<typeof stageSession>;

export type BoardDesign = { picture: DesignPicture; elements: Elements };
