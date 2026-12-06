// @harness-uid u_kw7hf3onif
import { lineGap } from './pictureFrame';
import { rgbGap } from './pictureColour';
import type { PictureFacts, Rgb } from './partPicture.types';
import type { StyleBorder, StyleEdge } from './partStyle.types';

const channels = (colour: string) => (colour.match(/\d+/g) ?? []).slice(0, 3).map(Number) as Rgb;

/**
 * Pure: the design's measured frame without a neighbour's line. A crop box rounded outwards
 * takes in the line of the element above or below. When the part's own style draws only one of
 * its top and bottom in the colour the picture shows on both, and leaves the other undrawn,
 * that other one is not the part's.
 */
export function ownBorder(design: PictureFacts, border?: StyleBorder): PictureFacts {
	const { sides, colour } = design.frame;
	if (!border || 'width' in border || !colour) return design;
	if (!sides.includes('top') || !sides.includes('bottom')) return design;
	const draws = (edge?: StyleEdge) => edge && rgbGap(channels(edge.colour), colour) <= lineGap;
	const [top, bottom] = [draws(border.top), draws(border.bottom)];
	if (Boolean(top) === Boolean(bottom)) return design;
	const other = top ? 'bottom' : 'top';
	if (border[other]) return design;
	return { ...design, frame: { ...design.frame, sides: sides.filter((side) => side !== other) } };
}
