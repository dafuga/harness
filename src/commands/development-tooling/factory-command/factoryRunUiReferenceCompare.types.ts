import type { CropComparisonResult } from '../../planning-collaboration/design-command/prototypeReferenceCrops.types';

export interface ReferenceCropComparisonRecord {
	cropId: string;
	state: string;
	viewport: 'phone' | 'desktop';
	referenceFile: string;
	referenceSha256: string;
	result: CropComparisonResult;
}
