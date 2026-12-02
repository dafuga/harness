// @harness-uid u_kw7hf3onif
import type { renderedCropBoxes } from './designCropCandidates';

export type CropRect = { x: number; y: number; width: number; height: number };
export type Elements = Awaited<ReturnType<typeof renderedCropBoxes>>;
