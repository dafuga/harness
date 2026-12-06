// @harness-uid u_kw7hf3onif
import type { Elements, RenderedItem } from './designCropCandidates.types';

export type VariantScan = {
	pageElements: Elements;
	tree: (el: RenderedItem) => string;
	owners: { name: string; held: Set<string> }[];
	pageName: string;
};
