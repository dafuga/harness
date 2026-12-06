// @harness-uid u_kw7hf3onif
import type { RenderedItem } from './designCropCandidates.types';

export type SharedSingle = { name: string; el: RenderedItem; shape: string };
export type HeldPart = { name: string; held: Set<string> };
