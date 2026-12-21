import type { PNG } from 'pngjs';
import type {
	PartReferenceCropLink,
	ToleranceApproval
} from '../../planning-collaboration/design-command/prototypeReferenceCrops.types';
import type { DesignMatchDomTextItem } from './factoryRunUiDesignDiff.types';

export interface DesignMatchScore {
	different: number;
	total: number;
	matchPercent: number;
	exactMatchPercent?: number;
	offsetX?: number;
	offsetY?: number;
	backgroundShift?: number;
	diffPng?: Buffer;
}

export type DesignMatchScorer = (
	refPng: PNG,
	actPng: PNG,
	maxChannelDiff: number
) => DesignMatchScore;

export interface CompareDesignCropInput {
	link: PartReferenceCropLink;
	referencePng: Buffer;
	actualPng: Buffer;
	targetPercent: number;
	toleranceApproval?: ToleranceApproval;
	ownerReviewApproved?: boolean;
	diffDir?: string;
	domTexts?: DesignMatchDomTextItem[];
	scorer?: DesignMatchScorer;
}
