// @harness-uid u_kw7hf3onif
import type { PageHeaderRule } from './buildAppSettings.types';
import type { Page } from '@playwright/test';
import type { CropRect, Elements } from './designCropCandidates.types';
import type { DesignPicture } from './designPlanPictures';

export type LayoutRole = 'app-shell' | 'sidebar' | 'page-header' | 'dialog-frame' | 'phone-tab-bar';

export type LayoutSlotName = 'page-content' | 'dialog-body';

export interface LayoutSlot {
	name: LayoutSlotName;
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface ViewportSize {
	width: number;
	height: number;
}

export interface DetectedLayout {
	id: string;
	layoutRole: LayoutRole;
	name: string;
	description: string;
	elementId: string;
	rect: CropRect;
	viewport: ViewportSize;
	artboard: string;
	artboardIndex: number;
	slot: LayoutSlot | null;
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

export interface CapturedBoard {
	html: string;
	viewport: ViewportSize;
	picture: DesignPicture;
	elements: Elements;
	detectedLayouts: DetectedLayout[];
}

export interface LayoutCropContext {
	page: Page;
	boards: CapturedBoard[];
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
	inSection: boolean;
	hasHeading: boolean;
	hasNav: boolean;
}

/** The artboard the layout detector reads, and the page headers `harness.build.json` names. */
export interface LayoutBoard {
	artboard: string;
	artboardIndex: number;
	phoneOnly?: boolean;
	pageHeaders?: PageHeaderRule[];
}
