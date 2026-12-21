import type { DesignMatchCropResult } from './factoryRunUiDesignDiff.types';

export interface BuildReferenceEntry {
	cropId: string;
	file: string;
	sha256: string;
	approvedBy: string;
	approvedAt: string;
	prototypeSha256: string;
	designMatchPercent: number;
}

export interface DualReferenceComparison {
	cropId: string;
	actualSha256: string;
	/** Comparison 1: approved prototype crop (design target, gates build loop). */
	prototypeComparison: DesignMatchCropResult;
	/** Comparison 2: approved build screenshot (strict regression baseline checked on every PR). */
	buildReference: {
		status: 'matched' | 'regressed' | 'unapproved-initial';
		referenceSha256: string | null;
		approvedBy?: string;
		approvedAt?: string;
		regressionPassed: boolean;
		reason?: string;
	};
}
