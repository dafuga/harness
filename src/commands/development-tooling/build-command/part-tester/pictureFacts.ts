// @harness-uid u_kw7hf3onif
import type { DesignBox } from '../buildPartRows.types';
import { gap, lab, palette, rgbGap, tones } from './pictureColour';
import { tightRadius } from './pictureCorners';
import { backgroundColour, lineGap, outsideColour, pictureFrame } from './pictureFrame';
import type { PartPicture, PictureFacts, PictureFrame, Rgb } from './partPicture.types';

/** A pixel is content when it differs this much from the background. */
export const contentGap = 10;
/** The colours a report lists: at most this many, each at least this share of the part. */
const listed = { most: 8, share: 0.01 };

/** The part of the box that holds content: inside its border line and its round corners. */
function contentZone(picture: PartPicture, background: Rgb, frame: PictureFrame) {
	const { box } = picture;
	const edge = frame.sides.length ? 4 : 1;
	const ringed = frame.sides.length === 4 ? frame.colour : undefined;
	const round = frame.radius ?? (ringed ? tightRadius(picture, background, ringed) : 0);
	const [left, top] = [box.x + edge, box.y + edge];
	const [right, bottom] = [box.x + box.width - edge, box.y + box.height - edge];
	// Outside the arc of a round corner the picture shows what lies around the part.
	const cut = (x: number, y: number) => {
		const across = Math.max(box.x + round - x, x - (box.x + box.width - 1 - round), 0);
		const down = Math.max(box.y + round - y, y - (box.y + box.height - 1 - round), 0);
		return across > 0 && down > 0 && Math.hypot(across, down) > round - edge;
	};
	return { left, top, right, bottom, cut };
}

/**
 * Pure: the box around everything a part draws on its background, relative to the part, and
 * how heavy it is: its contrast against the background summed up, as a number of pixels of
 * full contrast (black on white), so bolder, larger or darker text weighs more.
 */
export function pictureContent(
	picture: PartPicture,
	background: Rgb,
	frame: PictureFrame
): { content?: DesignBox; ink: number } {
	const { data, width, box } = picture;
	const zone = contentZone(picture, background, frame);
	const [back, known] = [lab(background), new Map<number, number>()];
	let [sum, x0, y0, x1, y1] = [0, Infinity, Infinity, -1, -1];
	for (let y = zone.top; y < zone.bottom; y++)
		for (let x = zone.left; x < zone.right; x++) {
			if (zone.cut(x, y)) continue;
			const i = (y * width + x) * 4;
			const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
			const off = known.get(key) ?? gap(lab([data[i], data[i + 1], data[i + 2]]), back);
			known.set(key, off);
			sum += off;
			if (off <= contentGap) continue;
			[x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
		}
	const ink = Math.round(sum / 10) / 10;
	if (x1 < 0) return { ink };
	return {
		content: { x: x0 - box.x, y: y0 - box.y, width: x1 - x0 + 1, height: y1 - y0 + 1 },
		ink
	};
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
	return {
		...{ width: box.width, height: box.height },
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
