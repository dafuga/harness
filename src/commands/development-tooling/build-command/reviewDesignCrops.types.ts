// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import type { stageSession } from './designPlanProposal';
import type { DesignPicture } from './designPlanPictures';
import type { CropRect, Elements } from './designCropCandidates.types';
import type { CropProblem } from './designCropFacts.types';

export type Context = {
	page: Page;
	board: DesignPicture;
	elements: Elements;
	session: ReturnType<typeof stageSession>;
};
export type Label = { name: string; description: string; file: string };
export type Row = Label & {
	ids: string[];
	picture: DesignPicture;
	reason: string;
	model: string;
	ok: boolean;
	problem: CropProblem | 'unchecked';
	priorFailures: string[];
	crowded: CropRect[];
};
