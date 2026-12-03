// @harness-uid u_kw7hf3onif
import type { CropRect } from './designCropCandidates.types';
import type { CropProblem } from './designCropFacts.types';
import type { PartPick } from './sharedPartCrop.types';

export type Side = 'left' | 'top' | 'right' | 'bottom';
/** Drawn content that a picture's edge cuts through: what it is, whether it belongs to the pictured part, and at which edges. */
export type Crossing = { name: string; own: boolean; sides: Side[] };
/** The picture cut for a part: its place on the artboard and the pick it was cut from. */
export type PartPicture = PartPick & CropRect & { name: string };
/** What code finds wrong with a part's picture: the reviewer's word for it, and the reason in full. */
export type PictureFinding = { problem: CropProblem; reason: string };
