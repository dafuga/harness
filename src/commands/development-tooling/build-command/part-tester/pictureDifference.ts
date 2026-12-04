// @harness-uid u_kw7hf3onif
import type { DesignBox } from '../buildPartRows.types';
import { gap, lab } from './pictureColour';
import { contentGap, pictureFacts } from './pictureFacts';
import type {
	Lab,
	PartPicture,
	PictureGap,
	PictureMeasure,
	Rgb,
	Shades
} from './partPicture.types';

/** A pixel has a match when the other picture has a like colour within this many pixels. */
export const matchReach = 2;
/** Two pixels are of a like colour when they are nearer than this: mixed edge pixels vary. */
export const matchGap = 20;

/** Horizontal 3-pixel average: cancels FreeType LCD RGB subpixel fringes on 1px text stems. */
function defringed({ data, width, box }: PartPicture, x: number, y: number): Rgb {
	const row = (box.y + y) * width;
	const a = (row + box.x + Math.max(0, x - 1)) * 4;
	const b = (row + box.x + x) * 4;
	const c = (row + box.x + Math.min(box.width - 1, x + 1)) * 4;
	return [
		Math.round((data[a] + data[b] + data[c]) / 3),
		Math.round((data[a + 1] + data[b + 1] + data[c + 1]) / 3),
		Math.round((data[a + 2] + data[b + 2] + data[c + 2]) / 3)
	];
}

/** The part's own pixels in Lab, and which of them draw something on its background. */
function shades(picture: PartPicture, background: Rgb): Shades {
	const { box } = picture;
	const known = new Map<number, Lab>();
	const back = lab(background);
	const seen = new Float32Array(box.width * box.height * 3);
	const drawn = new Uint8Array(box.width * box.height);
	for (let y = 0; y < box.height; y++)
		for (let x = 0; x < box.width; x++) {
			const rgb = defringed(picture, x, y);
			const key = (rgb[0] << 16) | (rgb[1] << 8) | rgb[2];
			const colour = known.get(key) ?? lab(rgb);
			known.set(key, colour);
			seen.set(colour, (y * box.width + x) * 3);
			drawn[y * box.width + x] = gap(colour, back) > contentGap ? 1 : 0;
		}
	return { width: box.width, height: box.height, lab: seen, drawn };
}

/** The other picture has a like colour within reach of the pixel at `x`, `y` of `one`. */
function matched(one: Shades, other: Shades, x: number, y: number): boolean {
	const i = (y * one.width + x) * 3;
	// Pictures of slightly different sizes are held middle to middle.
	const cx = x + Math.round((other.width - one.width) / 2);
	const cy = y + Math.round((other.height - one.height) / 2);
	for (let v = Math.max(0, cy - matchReach); v <= Math.min(other.height - 1, cy + matchReach); v++)
		for (
			let u = Math.max(0, cx - matchReach);
			u <= Math.min(other.width - 1, cx + matchReach);
			u++
		) {
			const j = (v * other.width + u) * 3;
			const [l, a, b] = [0, 1, 2].map((c) => one.lab[i + c] - other.lab[j + c]);
			if (Math.hypot(l, a, b) <= matchGap) return true;
		}
	return false;
}

/** The drawn pixels of `one` without a match in `other`: how many, of how many, and where. */
function unmatched(one: Shades, other: Shades) {
	let [drawn, lost, left, top, right, bottom] = [0, 0, Infinity, Infinity, -1, -1];
	for (let y = 0; y < one.height; y++)
		for (let x = 0; x < one.width; x++) {
			if (!one.drawn[y * one.width + x]) continue;
			drawn++;
			if (matched(one, other, x, y)) continue;
			lost++;
			[left, top] = [Math.min(left, x), Math.min(top, y)];
			[right, bottom] = [Math.max(right, x), Math.max(bottom, y)];
		}
	const where: DesignBox | undefined =
		right < 0 ? undefined : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
	return { drawn, lost, where };
}

/**
 * Pure: of the pixels that draw something on the background in either picture (text, icons,
 * lines, fills), the share that has no pixel of a like colour within two pixels in the other
 * picture. Text that sits a pixel or two off still matches; another weight, size, icon or
 * colour does not. `where` is the box around the unmatched pixels of the design crop, inside
 * the part, or of the built picture when the design has none.
 */
export function pictureDifference(
	design: PartPicture,
	built: PartPicture,
	grounds: { design: Rgb; built: Rgb }
): PictureGap {
	const [wanted, seen] = [shades(design, grounds.design), shades(built, grounds.built)];
	const [missing, extra] = [unmatched(wanted, seen), unmatched(seen, wanted)];
	const drawn = missing.drawn + extra.drawn;
	const share = drawn ? (missing.lost + extra.lost) / drawn : 0;
	const where = missing.where ?? extra.where;
	return { difference: Math.round(share * 1000) / 1000, ...(where ? { where } : {}) };
}

/** Pure: two pictures of a part measured, and how far they lie apart as a whole. */
export function comparePictures(
	wanted: PartPicture,
	built: PartPicture
): Omit<PictureMeasure, 'crop' | 'built'> {
	const [design, seen] = [pictureFacts(wanted), pictureFacts(built)];
	const grounds = { design: design.background, built: seen.background };
	return { design, seen, ...pictureDifference(wanted, built, grounds) };
}
