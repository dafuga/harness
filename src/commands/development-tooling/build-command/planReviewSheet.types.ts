// @harness-uid u_kw7hf3onif
import type { PlanPartAction, PlanPartGroup } from './planReviewTable.types';

/** RGBA colour tuple (0..255 per channel). */
export type Rgba = readonly [number, number, number, number];

/** Pixel buffer rendered into a PNG parts sheet. */
export interface SheetCanvas {
	width: number;
	height: number;
	data: Uint8Array;
}

/** Rectangle in canvas pixels. */
export interface SheetRect {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** Text style for bitmap labels on the parts sheet. */
export interface TextStyle {
	colour: Rgba;
	scale: number;
	maxWidth?: number;
}

/** One part card rendered onto the plan's parts sheet PNG. */
export interface SheetPart {
	name: string;
	group: PlanPartGroup;
	action: PlanPartAction;
	crop?: Buffer;
}
