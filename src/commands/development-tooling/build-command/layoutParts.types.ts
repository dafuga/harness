// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import type { CropRect, Elements } from './designCropCandidates.types';
import type { DesignPicture } from './designPlanPictures';

export type LayoutRole =
	| 'app-shell'
	| 'sidebar'
	| 'top-bar'
	| 'page-header'
	| 'dialog-frame'
	| 'phone-tab-bar';

export interface DetectedLayout {
	id: string;
	layoutRole: LayoutRole;
	name: string;
	description: string;
	elementId: string;
	rect: CropRect;
	backdrop: boolean;
}

export interface ExistingLayout {
	id: string;
	layoutRole: LayoutRole;
	match: string;
	source: string | null;
}

export interface PlannedLayout extends DetectedLayout {
	kind: 'layout';
	usedBy: string[];
	decision: 'reuse' | 'adapt' | 'new';
	designMatch: string | null;
	source: string | null;
	image: string;
}

export interface LayoutCropContext {
	page: Page;
	board: DesignPicture;
	elements: Elements;
	run: string;
}

export interface RawLandmark {
	tag: string;
	cls: string;
	role: string;
	dataLayout: string;
	elementId: string;
	rect: CropRect;
	inDialog: boolean;
	isOpenDialog: boolean;
	isDialogHead: boolean;
	inMain: boolean;
	inAside: boolean;
	hasNav: boolean;
}
