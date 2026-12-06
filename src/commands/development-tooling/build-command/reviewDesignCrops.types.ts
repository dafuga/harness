// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import type { stageSession } from './designPlanProposal';
import type { DesignPicture } from './designPlanPictures';
import type { CropRect, Elements } from './designCropCandidates.types';
import type { CropProblem } from './designCropFacts.types';
import type { PlannedLayout } from './layoutParts.types';
import type { SharedLibraryEntry } from './sharedLibraryCatalog.types';

export type Context = {
	page: Page;
	board: DesignPicture;
	elements: Elements;
	layouts?: PlannedLayout[];
	sharedLibrary?: SharedLibraryEntry[];
	session: ReturnType<typeof stageSession>;
	/** Every part of the review, for checks that weigh one pick against the others. */
	parts?: Row[];
};
/** One select-and-check round: its running number and the first model it may use. */
export type Pass = { index: number; rung: number };
export type Label = { name: string; description: string; file: string; usedBy?: string[] };
export type Row = Label & {
	ids: string[];
	/** True when the crop is cut from each element on its own instead of one rectangle around them. */
	separate: boolean;
	boxes: CropRect[];
	/** Each automatic retry: which one, and the rejection and model that ended the attempt before it. */
	retries: { attempt: number; reason: string; model: string }[];
	picture: DesignPicture;
	reason: string;
	model: string;
	ok: boolean;
	problem: CropProblem | 'unchecked';
	priorFailures: string[];
	crowded: CropRect[];
};
