// @harness-uid u_kw7hf3onif
import { colourParts } from './partLook';

/* global DOMPoint, getComputedStyle, SVGElement, SVGGeometryElement */
/*
 * In-page functions, like partStyle. A design draws a mark as a box with a CSS background; a
 * built part may draw the same mark as an svg shape. A person sees one fill, so both are read.
 */

/** Points tried along each side of a shape's own box to find how much of it the fill covers. */
const grid = 12;
/** A fill is seen from this alpha on, as a CSS background is. */
const faintest = 0.02;

/** The share of a shape's own box that its fill covers: none for lines that enclose no area. */
function filledShare(shape: SVGGeometryElement): number {
	const box = shape.getBBox();
	if (!(box.width > 0 && box.height > 0)) return 0;
	let inside = 0;
	for (let row = 0; row < grid; row++)
		for (let column = 0; column < grid; column++) {
			const x = box.x + ((column + 0.5) / grid) * box.width;
			const y = box.y + ((row + 0.5) / grid) * box.height;
			if (shape.isPointInFill(new DOMPoint(x, y))) inside++;
		}
	return inside / (grid * grid);
}

/**
 * The fill of an svg shape (rect, circle, path and the like): its colour as red, green, blue and
 * alpha, and the share of its box it covers. The colour is the computed one, so a theme token is
 * its value and `currentColor` the text colour where the shape stands; `fill-opacity` is part of
 * its alpha, as the alpha of a background colour is. Nothing for an element that is no shape,
 * for `fill: none` (a stroke is a line, not a fill), for a gradient or pattern (`url(#...)`,
 * left out as a background image is), for a see-through fill, and for a fill that covers no area.
 * The element's `opacity` is left to the caller, which treats it as it does for a background.
 */
export function shapeFill(el: Element): { colour: number[]; share: number } | undefined {
	if (!(el instanceof SVGGeometryElement)) return undefined;
	const style = getComputedStyle(el);
	const said = style.fill;
	if (said === 'none' || said.startsWith('url(')) return undefined;
	const [red, green, blue, alpha] = colourParts(/currentcolor/i.test(said) ? style.color : said);
	const opacity = parseFloat(style.fillOpacity);
	const seen = alpha * (Number.isNaN(opacity) ? 1 : opacity);
	if (seen < faintest) return undefined;
	const share = filledShare(el);
	return share > 0 ? { colour: [red, green, blue, seen], share } : undefined;
}

/** `rgb(r,g,b)` of a colour as it lies on white. */
const onWhite = ([red, green, blue, alpha]: number[]) =>
	`rgb(${[red, green, blue].map((part) => Math.round(part * alpha + 255 * (1 - alpha))).join(',')})`;

/**
 * Every colour a person sees one shape of an svg draw, on white: that of its stroke, and that
 * of its fill where the fill covers area. Nothing for a shape that only defines another.
 */
export function shapeColours(shape: SVGElement): string[] {
	const style = getComputedStyle(shape);
	const hidden = style.display === 'none' || style.visibility === 'hidden';
	if (hidden || shape.closest('defs,clipPath,mask,pattern,marker,symbol')) return [];
	const stroked = style.stroke !== 'none' && parseFloat(style.strokeWidth) > 0;
	const said = /currentcolor/i.test(style.stroke) ? style.color : style.stroke;
	const line = stroked ? colourParts(said) : undefined;
	const drawn = [line && line[3] >= 0.05 ? line : undefined, shapeFill(shape)?.colour];
	return drawn.flatMap((colour) => (colour ? [onWhite(colour)] : []));
}
