// @harness-uid u_kw7hf3onif
import type { DesignBox } from '../buildPartRows.types';
import type { EyePair } from './partEyeReview.types';
import type { Picture } from './partPicture.types';
import { boxAround } from './partShell';
import type { PartReport } from './partTester.types';
import { pngBytes } from './pngBytes';
import { pngPixels } from './pngPixels';

/** The one colour a slot is covered with in both pictures: a plain mid grey, fully opaque. */
const cover = [128, 128, 128, 255];
/** How far the design crop may be from the size of the part with its slot, in pixels. */
const slack = 2;

const sized = ({ width, height }: { width: number; height: number }) => `${width}x${height} px`;

/** What of a box on the artboard lies in a picture whose top left corner is the origin's. */
function inPicture(box: DesignBox, origin: DesignBox, picture: Picture): DesignBox | undefined {
	const [x, y] = [Math.round(box.x - origin.x), Math.round(box.y - origin.y)];
	const [left, top] = [Math.max(0, x), Math.max(0, y)];
	const right = Math.min(picture.width, x + Math.round(box.width));
	const bottom = Math.min(picture.height, y + Math.round(box.height));
	if (right <= left || bottom <= top) return undefined;
	return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * Pure: where a layout's slot lies in its design crop and in its built picture. Both pictures
 * start at the top left corner of the box around the part's own box and its slot: the plan cuts
 * the crop of a layout with a slot as that box, and the tester pictures the built shell with the
 * same room. The design's slot is where the rows have it, the built one where the tester saw its
 * placeholder. Throws when that cannot be told, or when a slot leaves nothing of a picture to
 * judge: the caller then lets the tier-1 fail stand.
 */
export function slotPlaces(
	{ shell, advisory }: Pick<PartReport, 'shell' | 'advisory'>,
	design: Picture,
	built: Picture
): [DesignBox, DesignBox] {
	const why = (reason: string) => new Error(`the ${shell?.name} slot cannot be covered: ${reason}`);
	if (!shell?.seen) throw why('the tester did not see it in the built part');
	if (!advisory?.design) throw why("the part's own box is not recorded");
	const around = boxAround(advisory.design, shell.box);
	const off = [design.width - around.width, design.height - around.height];
	if (off.some((side) => Math.abs(side) > slack))
		throw why(
			`the design crop is ${sized(design)}, not the ${sized(around)} of the part with its slot`
		);
	const places = [inPicture(shell.box, around, design), inPicture(shell.seen, around, built)];
	const whole = [design, built].some(
		(picture, at) =>
			(places[at]?.width ?? 0) * (places[at]?.height ?? 0) >= picture.width * picture.height
	);
	if (!places[0] || !places[1]) throw why('it lies outside the pictures');
	if (whole) throw why('it leaves nothing of a picture to judge');
	return [places[0], places[1]];
}

/** A picture with one box of it painted the cover colour, as a PNG. */
function covered(picture: Picture, at: DesignBox): Buffer {
	const data = new Uint8Array(picture.data);
	const row = new Uint8Array(at.width * 4);
	for (let x = 0; x < at.width; x++) row.set(cover, x * 4);
	for (let y = at.y; y < at.y + at.height; y++) data.set(row, (y * picture.width + at.x) * 4);
	return pngBytes({ ...picture, data });
}

/**
 * The picture pair as a reviewer is shown it. What a layout's slot holds is not the layout's:
 * the plan draws a stand-in into the design crop ('page content', large) and the tester another
 * into the built picture (the slot's name, small), and a reviewer took the two for a difference
 * of the part. So the slot is covered with one plain grey box in both pictures, and the pair
 * names the slot so that the instruction says what the box is. The pair of any other part is
 * returned as it is, byte for byte. Throws when the slot cannot be covered: the review does
 * not run on pictures that still show a stand-in.
 */
export function coverSlot(report: PartReport, pair: EyePair): EyePair {
	const { shell } = report;
	if (!shell) return pair;
	const read = (bytes: Buffer, what: string) => {
		try {
			return pngPixels(bytes);
		} catch (error) {
			const reason = error instanceof Error ? error.message : String(error);
			throw new Error(`the ${shell.name} slot cannot be covered: the ${what}: ${reason}`);
		}
	};
	const [design, built] = [read(pair.design, 'design crop'), read(pair.built, 'built picture')];
	const [wanted, seen] = slotPlaces(report, design, built);
	return {
		...pair,
		...{ design: covered(design, wanted), built: covered(built, seen), slot: shell.name }
	};
}
