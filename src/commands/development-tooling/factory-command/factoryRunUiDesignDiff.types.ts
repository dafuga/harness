// @harness-uid u_kw7hf3onif
import type {
	CropViewport,
	PartReferenceCropLink,
	ToleranceApproval
} from '../../planning-collaboration/design-command/prototypeReferenceCrops.types';

export type DesignMatchDiffCategory = 'size' | 'spacing' | 'missing' | 'extra' | 'text' | 'color';

export interface DesignMatchDifferenceItem {
	category: DesignMatchDiffCategory;
	region: string;
	summary: string;
	pixelSharePct: number;
}

export interface DesignMatchDomTextItem {
	text: string;
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface DesignMatchCropResult {
	cropId: string;
	state: string;
	viewport: CropViewport;
	referenceFile: string;
	referenceSha256: string;
	matchPercent: number;
	exactMatchPercent?: number;
	offsetX?: number;
	offsetY?: number;
	backgroundShift?: number;
	targetPercent: number;
	diffPixels: number;
	totalPixels: number;
	passed: boolean;
	toleranceApproved: boolean;
	approvedBy?: string;
	width: number;
	height: number;
	expectedWidth: number;
	expectedHeight: number;
	diffPngPath?: string;
	diffPngBase64?: string;
	summary: string;
	differences: DesignMatchDifferenceItem[];
}

export interface DesignMatchRoundRecord {
	round: number;
	model: string;
	effort?: string;
	matchPercent: number;
	targetPercent: number;
	targetMet: boolean;
	elapsedMs: number;
	startedAt: string;
	completedAt: string;
	summary: string;
	codeSha256: string;
	renderedVia: 'warm-pool' | 'local-browser' | 'injected';
	crops: DesignMatchCropResult[];
}

export type DesignMatchLoopStatus = 'matched' | 'max-rounds-reached' | 'error';

export interface DesignMatchPartReport {
	part: string;
	target: string;
	model: string;
	effort?: string;
	targetPercent: number;
	maxRounds: number;
	status: DesignMatchLoopStatus;
	finalMatchPercent: number;
	totalElapsedMs: number;
	recordedAt: string;
	trackerItem?: string;
	trackerNotesRecorded?: number;
	/** Shared by the parts of one build. */
	buildId?: string;
	planTitle?: string;
	rounds: DesignMatchRoundRecord[];
}

export interface DesignMatchFeedback {
	part: string;
	target: string;
	round: number;
	nextRound: number;
	maxRounds: number;
	targetPercent: number;
	currentMatchPercent: number;
	summary: string;
	previousCode: string;
	crops: Array<{
		cropId: string;
		state: string;
		viewport: CropViewport;
		matchPercent: number;
		targetPercent: number;
		diffPngPath?: string;
		summary: string;
		differences: DesignMatchDifferenceItem[];
	}>;
	diffImagesBase64: string[];
	parts?: DesignMatchFeedback[];
}

export interface DesignMatchCapturedShot {
	cropId: string;
	state: string;
	viewport: CropViewport;
	width: number;
	height: number;
	bytes: Buffer;
	domTexts?: DesignMatchDomTextItem[];
}

export interface DesignMatchRenderResult {
	shots: DesignMatchCapturedShot[];
	renderedVia: 'warm-pool' | 'local-browser' | 'injected';
}

export interface DesignMatchLoopConfig {
	targetPercent: number;
	maxRounds: number;
	perPartTargets: Record<string, number>;
	toleranceApprovals: Map<string, ToleranceApproval>;
	referenceCropsDir?: string;
}

export type DesignMatchCandidateRenderer = (request: {
	root: string;
	part: string;
	target: string;
	uiPartCode: string;
	preparedTargets: Record<string, unknown>[];
	referenceCrops: PartReferenceCropLink[];
	outDir: string;
	bag: Record<string, unknown>;
}) => Promise<DesignMatchRenderResult>;
