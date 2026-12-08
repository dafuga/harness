// @harness-uid u_kw7hf3onif
import type { DesignBox } from '../buildPartRows.types';
import { gap, lab, palette, rgbGap, tones } from './pictureColour';
import { cornerWedges, outsideCorners } from './pictureCorners';
import { backgroundColour, lineGap, outsideColour, pictureFrame } from './pictureFrame';
import type { PartPicture, PictureFacts, PictureFrame, Rgb } from './partPicture.types';

/** A pixel is content when it differs this much from the background. */
export const contentGap = 10;
/**
 * A pixel contrasts strongly when it differs this much. In run hlgx82 the soft shadow under a
 * selected pill lay 10 to 15 from its background and stretched the content box by 13 pixels;
 * the letters and icons beside it reach 80.
 */
const strongGap = 20;
/** The colours a report lists: at most this many, each at least this share of the part. */
const listed = { most: 8, share: 0.01 };

/** A pixel this far inside the arc of a corner that shows the page behind is still left out. */
const wedgeInset = 2;

/**
 * The radius of each corner of the part's box: the one measured on what shows around the part,
 * else what each corner of a tight picture shows of the page behind it.
 */
function cornerRadii(picture: PartPicture, background: Rgb, frame: PictureFrame): number[] {
	if (frame.radius !== undefined) return [0, 1, 2, 3].map(() => frame.radius ?? 0);
	return cornerWedges(picture, background, frame.colour ?? background);
}

/**
 * Pure: the pixels of a tight picture that show the page behind the part, outside its round
 * corners, and the line along them: they are nothing the part draws. None when no corner does.
 */
export function wedgeCut(picture: PartPicture, { background, frame }: PictureFacts) {
	if (frame.radius !== undefined) return undefined;
	const radii = cornerWedges(picture, background, frame.colour ?? background);
	return radii.some(Boolean) ? outsideCorners(picture.box, radii, wedgeInset) : undefined;
}

/** The part of the box that holds content: inside its border line and its round corners. */
function contentZone(picture: PartPicture, background: Rgb, frame: PictureFrame) {
	const { box } = picture;
	const edge = frame.sides.length ? 4 : 1;
	const [left, top] = [box.x + edge, box.y + edge];
	const [right, bottom] = [box.x + box.width - edge, box.y + box.height - edge];
	// Outside the arc of a round corner the picture shows what lies around the part.
	const cut = outsideCorners(box, cornerRadii(picture, background, frame), edge);
	return { left, top, right, bottom, cut };
}

/** The pixels a box is drawn around, as its least and greatest column and row; none at first. */
const nowhere = [Infinity, Infinity, -1, -1];
const reach = ([x0, y0, x1, y1]: number[], x: number, y: number) => [
	Math.min(x0, x),
	Math.min(y0, y),
	Math.max(x1, x),
	Math.max(y1, y)
];
const reached = ([x0, y0, x1, y1]: number[], { box }: PartPicture): DesignBox | undefined =>
	x1 < 0 ? undefined : { x: x0 - box.x, y: y0 - box.y, width: x1 - x0 + 1, height: y1 - y0 + 1 };

/**
 * Pure: the box around everything a part draws on its background, relative to the part, faint
 * pixels such as a soft shadow included; the box around its strongly contrasting pixels alone;
 * and how heavy it all is: its contrast against the background summed up, as a number of pixels
 * of full contrast (black on white), so bolder, larger or darker text weighs more.
 */
export function pictureContent(
	picture: PartPicture,
	background: Rgb,
	frame: PictureFrame
): Pick<PictureFacts, 'content' | 'strong' | 'ink'> {
	const { data, width } = picture;
	const zone = contentZone(picture, background, frame);
	const [back, known] = [lab(background), new Map<number, number>()];
	let [sum, all, plain] = [0, nowhere, nowhere];
	for (let y = zone.top; y < zone.bottom; y++)
		for (let x = zone.left; x < zone.right; x++) {
			if (zone.cut(x, y)) continue;
			const i = (y * width + x) * 4;
			const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
			const off = known.get(key) ?? gap(lab([data[i], data[i + 1], data[i + 2]]), back);
			known.set(key, off);
			sum += off;
			if (off <= contentGap) continue;
			all = reach(all, x, y);
			if (off > strongGap) plain = reach(plain, x, y);
		}
	const [content, strong] = [reached(all, picture), reached(plain, picture)];
	const ink = Math.round(sum / 10) / 10;
	return { ...(content ? { content } : {}), ...(strong ? { strong } : {}), ink };
}

/** Pure: what a person sees of the part in one picture, as numbers a report can hold. */
export function pictureFacts(picture: PartPicture): PictureFacts {
	const { box } = picture;
	const outside = outsideColour(picture);
	const background = backgroundColour(picture);
	const frame = pictureFrame(picture, background, outside);
	const colours = palette(tones(picture, [box]))
		.filter((colour) => colour.share >= listed.share)
		.slice(0, listed.most)
		.map(({ rgb, share }) => ({ rgb, share: Math.round(share * 1000) / 1000 }));
	const beyond = [picture.width - box.x - box.width, picture.height - box.y - box.height];
	const room: PictureFacts['room'] = [box.x, box.y, beyond[0], beyond[1]];
	return {
		...{ width: box.width, height: box.height },
		...(room.some((side) => side > 0) ? { room } : {}),
		...(outside ? { outside } : {}),
		background,
		filled: !outside || rgbGap(background, outside) > lineGap,
		palette: colours,
		frame,
		...pictureContent(picture, background, frame)
	};
}

/** Pure: a part's own pixels as a picture of their own, with nothing around them. */
export function ownPicture({ data, width, box }: PartPicture): PartPicture {
	const own = new Uint8Array(box.width * box.height * 4);
	for (let y = 0; y < box.height; y++) {
		const from = ((box.y + y) * width + box.x) * 4;
		own.set(data.subarray(from, from + box.width * 4), y * box.width * 4);
	}
	const whole = { x: 0, y: 0, width: box.width, height: box.height };
	return { width: box.width, height: box.height, data: own, box: whole };
}
