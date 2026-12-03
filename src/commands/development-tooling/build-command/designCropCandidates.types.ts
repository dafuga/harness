// @harness-uid u_kw7hf3onif
import type { measureRendered } from './designCropCandidates';
export type CropRect = { x: number; y: number; width: number; height: number };
export type Edges = { left: number; top: number; right: number; bottom: number };
/** One selectable row of the rendered design: a visible element, or with tag text a loose run of text inside its parent. */
export type RenderedItem = {
	id: string;
	parent: string;
	tag: string;
	role: string;
	label: string;
	text: string;
	size: string;
	rect: CropRect;
	/** True when the element draws a background or border of its own. */
	painted: boolean;
	/** True when the design itself hides part of it, behind a box that clips its overflow or past the artboard. */
	trimmed: boolean;
};
export type Elements = RenderedItem[];

export type Measured = ReturnType<typeof measureRendered>['items'];
