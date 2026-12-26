import type { PrototypeBundle } from './prototypeSchema';

export type CropViewport = 'phone' | 'tablet' | 'desktop';
export type CropKind = 'page' | 'component';
export type CropMethod = 'data-part' | 'data-m' | 'bbox' | 'viewport';

export interface CropBounds {
	x: number;
	y: number;
	width: number;
	height: number;
	selector: string;
	method: CropMethod;
}

export interface ReferenceCropEntry {
	id: string;
	kind: CropKind;
	part: string;
	page: string;
	state: string;
	viewport: CropViewport;
	file: string;
	sha256: string;
	bytes: number;
	width: number;
	height: number;
	crop: CropBounds;
}

export interface MissingReferenceCrop {
	id: string;
	kind: CropKind;
	part: string;
	state: string;
	viewport: CropViewport;
	reason: string;
}

export interface PrototypeApprovalProof {
	status: 'approved' | 'unapproved';
	approvedBy?: string;
	approvedAt?: string;
	trackerItem?: string;
	proofSha256?: string;
}

export interface PrototypeSourceMeta {
	artifact: string;
	version: string;
	sha256: string;
	sourcePath?: string;
	markerContract: 'data-part' | 'data-part-or-data-m';
}

export interface MockFixtureMeta {
	source: string;
	sha256: string;
	fixedTime: string;
	timezoneId: string;
	locale: string;
	theme: 'dark' | 'light';
	designOnlyHidden?: boolean;
}

export interface ReferenceCropsManifest {
	schemaVersion: 1;
	generatedAt: string;
	prototype: PrototypeSourceMeta;
	approval: PrototypeApprovalProof;
	mockFixture: MockFixtureMeta;
	viewports: {
		phone: { width: 390; height: 844; deviceScaleFactor: 1 };
		tablet?: { width: 834; height: 1194; deviceScaleFactor: 1 };
		desktop: { width: 1440; height: 900; deviceScaleFactor: 1 };
	};
	crops: Record<string, ReferenceCropEntry>;
	missing?: MissingReferenceCrop[];
	manifestSha256: string;
}

export interface PartReferenceCropLink {
	id: string;
	state: string;
	viewport: CropViewport;
	file: string;
	sha256: string;
	width: number;
	height: number;
	crop: CropBounds;
}

export interface ToleranceApproval {
	cropId: string;
	cropSha256: string;
	approvedBy: string;
	approvedAt: string;
	approvalItem: string;
	reason: string;
	maxChannelDiff: number;
	maxDiffPixelRatio: number;
}

export interface CropComparisonResult {
	match?: number;
	exactMatch?: number;
	perceptualMatch?: number;
	offsetX?: number;
	offsetY?: number;
	designTarget?: number;
	passed: boolean;
	width: number;
	height: number;
	expectedWidth: number;
	expectedHeight: number;
	diffPixels: number;
	totalPixels: number;
	diffPixelRatio: number;
	maxChannelDiff: number;
	toleranceApplied: boolean;
	approvedBy?: string;
	reason?: string;
}

export interface PrototypeCropOptions {
	layoutFrom?: string;
	root: string;
	source: string;
	outDir: string;
	artifact?: string;
	version?: string;
	approval: PrototypeApprovalProof;
	mockFixtureSource?: string;
	partsFilter?: string[];
	statesFilter?: string[];
	viewports?: CropViewport[];
	planName?: string;
}

export interface HubPageRecipe {
	pageName: string;
	route: string;
	setup: string[];
	states: string[];
}

export interface HubComponentScene {
	id: string;
	page: string;
	setup: string[];
	clickSelectors?: string[];
	/** Actions pressed after the clicks. */
	then?: string[];
	parts: string[];
	state?: string;
}

export interface CaptureCollector {
	controls?: Map<string, unknown[]>;
	crops: Record<string, ReferenceCropEntry>;
	missing: MissingReferenceCrop[];
}

export interface FilterSets {
	statesAllow: Set<string> | null;
	partsAllow: Set<string> | null;
}

export interface LoadedPrototypeSource {
	kind: 'bundle' | 'html';
	html: string;
	assetDir: string;
	sourcePath: string;
	artifact: string;
	version: string;
	sha256: string;
}

export interface LoadedWithBundle extends LoadedPrototypeSource {
	bundle?: PrototypeBundle;
}
