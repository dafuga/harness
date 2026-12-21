import type { PartReferenceCropLink } from '../../planning-collaboration/design-command/prototypeReferenceCrops.types';

export interface TargetWithCrops {
	part: string;
	target: string;
	targetPercent: number;
	referenceCrops: PartReferenceCropLink[];
}
