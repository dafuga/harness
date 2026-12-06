// @harness-uid u_kw7hf3onif
import type { CropRect } from './designCropCandidates.types';

/** One pictured part weighed for duplicate crops against other parts of the same kind. */
export type PicturedPart = CropRect & {
	name: string;
	file: string;
	sha256: string;
	usedBy?: string[];
	ids?: string[];
};
/** A part whose picture duplicates another part of the same kind. */
export type DuplicateFault = { part: string; duplicateOf: string; reason: string };
