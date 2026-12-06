// @harness-uid u_kw7hf3onif
import type { Rgba, SheetCanvas, SheetRect, TextStyle } from './planReviewSheet.types';

/** Compact 5x7 ASCII glyphs (7 rows, 5-bit bitmasks per character, uppercase + digits + symbols). */
const GLYPHS: Record<string, readonly number[]> = {
	' ': [0, 0, 0, 0, 0, 0, 0],
	'!': [4, 4, 4, 4, 4, 0, 4],
	'#': [10, 10, 31, 10, 31, 10, 10],
	'(': [2, 4, 8, 8, 8, 4, 2],
	')': [8, 4, 2, 2, 2, 4, 8],
	'+': [0, 4, 4, 31, 4, 4, 0],
	',': [0, 0, 0, 0, 0, 4, 8],
	'-': [0, 0, 0, 31, 0, 0, 0],
	'.': [0, 0, 0, 0, 0, 0, 4],
	'/': [1, 2, 2, 4, 8, 8, 16],
	':': [0, 4, 0, 0, 0, 4, 0],
	'[': [14, 8, 8, 8, 8, 8, 14],
	']': [14, 2, 2, 2, 2, 2, 14],
	_: [0, 0, 0, 0, 0, 0, 31],
	'|': [4, 4, 4, 4, 4, 4, 4],
	'0': [14, 17, 19, 21, 25, 17, 14],
	'1': [4, 12, 4, 4, 4, 4, 14],
	'2': [14, 17, 1, 2, 4, 8, 31],
	'3': [30, 1, 1, 14, 1, 1, 30],
	'4': [2, 6, 10, 18, 31, 2, 2],
	'5': [31, 16, 30, 1, 1, 17, 14],
	'6': [14, 16, 30, 17, 17, 17, 14],
	'7': [31, 1, 2, 4, 8, 8, 8],
	'8': [14, 17, 17, 14, 17, 17, 14],
	'9': [14, 17, 17, 15, 1, 2, 12],
	A: [14, 17, 17, 31, 17, 17, 17],
	B: [30, 17, 17, 30, 17, 17, 30],
	C: [14, 17, 16, 16, 16, 17, 14],
	D: [28, 18, 17, 17, 17, 18, 28],
	E: [31, 16, 16, 30, 16, 16, 31],
	F: [31, 16, 16, 30, 16, 16, 16],
	G: [14, 17, 16, 23, 17, 17, 15],
	H: [17, 17, 17, 31, 17, 17, 17],
	I: [14, 4, 4, 4, 4, 4, 14],
	J: [7, 2, 2, 2, 18, 18, 12],
	K: [17, 18, 20, 24, 20, 18, 17],
	L: [16, 16, 16, 16, 16, 16, 31],
	M: [17, 27, 21, 21, 17, 17, 17],
	N: [17, 25, 21, 19, 17, 17, 17],
	O: [14, 17, 17, 17, 17, 17, 14],
	P: [30, 17, 17, 30, 16, 16, 16],
	Q: [14, 17, 17, 17, 21, 18, 13],
	R: [30, 17, 17, 30, 20, 18, 17],
	S: [15, 16, 16, 14, 1, 1, 30],
	T: [31, 4, 4, 4, 4, 4, 4],
	U: [17, 17, 17, 17, 17, 17, 14],
	V: [17, 17, 17, 17, 17, 10, 4],
	W: [17, 17, 17, 21, 21, 27, 17],
	X: [17, 17, 10, 4, 10, 17, 17],
	Y: [17, 17, 10, 4, 4, 4, 4],
	Z: [31, 1, 2, 4, 8, 16, 31]
};

/** Pixel width of a bitmap string at the given integer scale. */
export const textWidth = (text: string, scale = 1) =>
	text.length ? (text.length * 6 - 1) * scale : 0;

/** Fill a clipped rectangle on the canvas with an opaque RGBA colour. */
export function fillRect(canvas: SheetCanvas, rect: SheetRect, colour: Rgba) {
	const left = Math.max(0, Math.floor(rect.x));
	const top = Math.max(0, Math.floor(rect.y));
	const right = Math.min(canvas.width, Math.floor(rect.x + rect.width));
	const bottom = Math.min(canvas.height, Math.floor(rect.y + rect.height));
	for (let y = top; y < bottom; y++) {
		for (let x = left; x < right; x++) canvas.data.set(colour, (y * canvas.width + x) * 4);
	}
}

/** Draw a 1px border around a rectangle. */
export function strokeRect(canvas: SheetCanvas, rect: SheetRect, colour: Rgba) {
	fillRect(canvas, { x: rect.x, y: rect.y, width: rect.width, height: 1 }, colour);
	fillRect(
		canvas,
		{ x: rect.x, y: rect.y + rect.height - 1, width: rect.width, height: 1 },
		colour
	);
	fillRect(canvas, { x: rect.x, y: rect.y, width: 1, height: rect.height }, colour);
	fillRect(
		canvas,
		{ x: rect.x + rect.width - 1, y: rect.y, width: 1, height: rect.height },
		colour
	);
}

/** Draw a single 5x7 glyph at `origin` scaled by `style.scale`. */
function drawGlyph(
	canvas: SheetCanvas,
	char: string,
	origin: { x: number; y: number },
	style: TextStyle
) {
	const rows = GLYPHS[char.toUpperCase()] ?? GLYPHS[' '];
	const s = style.scale;
	for (let r = 0; r < 7; r++) {
		const bits = rows[r];
		for (let c = 0; c < 5; c++) {
			if ((bits >> (4 - c)) & 1)
				fillRect(
					canvas,
					{ x: origin.x + c * s, y: origin.y + r * s, width: s, height: s },
					style.colour
				);
		}
	}
}

/** Truncate text with `...` so it fits `maxWidth` pixels at `scale`. */
function fitText(text: string, scale: number, maxWidth?: number) {
	if (!maxWidth || textWidth(text, scale) <= maxWidth) return text;
	const maxChars = Math.max(1, Math.floor((maxWidth + scale) / (6 * scale)));
	return maxChars <= 3 ? text.slice(0, maxChars) : text.slice(0, maxChars - 3) + '...';
}

/** Draw crisp ASCII text at `(x, y)` on the canvas, truncating cleanly when `maxWidth` is set. */
export function drawText(
	canvas: SheetCanvas,
	text: string,
	origin: { x: number; y: number },
	style: TextStyle
) {
	const shown = fitText(text.replace(/\s+/g, ' ').trim(), style.scale, style.maxWidth);
	for (let i = 0; i < shown.length; i++)
		drawGlyph(canvas, shown[i], { x: origin.x + i * 6 * style.scale, y: origin.y }, style);
}
