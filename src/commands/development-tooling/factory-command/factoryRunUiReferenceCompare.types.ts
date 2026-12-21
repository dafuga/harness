import type { CropComparisonResult } from '../../planning-collaboration/design-command/prototypeReferenceCrops.types';

export interface ReferenceCropComparisonRecord {
	cropId: string;
	state: string;
	viewport: 'phone' | 'desktop';
	referenceFile: string;
	referenceSha256: string;
	result: CropComparisonResult;
}

export interface NormalizedCropMatch {
	matchPercent: number;
	exactMatch: boolean;
	perceptualMatchPercent?: number;
	offsetX?: number;
	offsetY?: number;
	passed: boolean;
	reason?: string;
}

export interface DesignMatchComparisonRecord extends ReferenceCropComparisonRecord {
	targetPercent: number;
	matchPercent: number;
	exactMatch: boolean;
	perceptualMatchPercent?: number;
	offsetX?: number;
	offsetY?: number;
	passed: boolean;
	reason?: string;
}

export interface CropPercentComparison extends NormalizedCropMatch {
	result: CropComparisonResult;
}

export interface DesignMatchSummary {
	targetPercent: number;
	passed: boolean;
	minMatchPercent: number;
	comparisons: DesignMatchComparisonRecord[];
}
