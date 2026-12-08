// @harness-uid u_kw7hf3onif
import type { DesignBox } from '../buildPartRows.types';
import type { PartPicture, Picture } from './partPicture.types';
import type { OwnCut, PicturePlace, ReachClip } from './partPictureAlign.types';

/** How far, in pixels, this computer may draw a part from where another computer's plan cut it. */
export const placeReach = 24;

/** The pixels one place is compared on at most: a larger crop is sampled along its diagonals. */
const sampleLimit = 40_000;

/** Colour channels further apart than this differ: text smoothing alone stays under it. */
const channelGap = 48;

/**
 * Pure: the region around the plan's cut that the part may lie in on this computer, kept inside
 * the size the artboard is rendered at, and where the plan's cut lies in that region.
 */
export function reachAround(
	cut: DesignBox,
	viewport: { width: number; height: number },
	reach = placeReach
): ReachClip {
	const within = (room: number) => Math.max(0, Math.min(reach, Math.floor(room)));
	const [left, top] = [within(cut.x), within(cut.y)];
	const right = within(viewport.width - cut.x - cut.width);
	const bottom = within(viewport.height - cut.y - cut.height);
	const clip = {
		x: cut.x - left,
		y: cut.y - top,
		width: cut.width + left + right,
		height: cut.height + top + bottom
	};
	return { clip, at: { x: left, y: top } };
}

/**
 * Pure: the cut that holds a part whole where this computer draws it: its own box here with the
 * room the plan's crop shows on each side (left, top, right, bottom), kept inside the size the
 * artboard is rendered at. Other fonts draw a part taller or wider than the plan's crop is.
 */
export function ownCut(
	box: DesignBox,
	room: number[],
	viewport: { width: number; height: number }
): OwnCut {
	const [x, y] = [Math.max(0, box.x - room[0]), Math.max(0, box.y - room[1])];
	const right = Math.min(viewport.width, box.x + box.width + room[2]);
	const bottom = Math.min(viewport.height, box.y + box.height + room[3]);
	const clip = { x, y, width: right - x, height: bottom - y };
	return { clip, box: { ...box, x: box.x - x, y: box.y - y } };
}

/**
 * Pure: a part pictured whole where this computer draws it, `here`, at the size its plan drew
 * it, `plan`, around the one place it leaves open, `open` in the part's own box. The tester
 * fills that place at the plan's size, so the built part has the plan's size whatever this
 * computer draws in the place: the lines the place is larger by here are left out at its middle,
 * and the lines it is smaller by are repeated there. What lies before that middle is counted
 * from the part's near edges and the rest from its far edges, so each of the part's own outer
 * rows and columns is in the cut, where the plan's crop has it.
 */
export function planSized(here: PartPicture, plan: PartPicture, open: DesignBox): PartPicture {
	const lines = (side: 'x' | 'y', size: 'width' | 'height') => {
		const middle = plan.box[side] + open[side] + Math.floor(open[size] / 2);
		const [start, grown] = [here.box[side] - plan.box[side], here.box[size] - plan.box[size]];
		return Array.from({ length: plan[size] }, (_, at) => start + at + (at < middle ? 0 : grown));
	};
	const [columns, rows] = [lines('x', 'width'), lines('y', 'height')];
	const data = new Uint8Array(plan.width * plan.height * 4).fill(255);
	rows.forEach((row, y) => {
		if (row < 0 || row >= here.height) return;
		columns.forEach((column, x) => {
			if (column < 0 || column >= here.width) return;
			const from = (row * here.width + column) * 4;
			data.set(here.data.subarray(from, from + 4), (y * plan.width + x) * 4);
		});
	});
	return { width: plan.width, height: plan.height, data, box: plan.box };
}

/** Pure: the crop's pixels a place is compared on: inside its pieces, thinned along diagonals. */
function samples(crop: Picture, pieces?: DesignBox[]): number[] {
	const step = Math.max(1, Math.ceil((crop.width * crop.height) / sampleLimit));
	const inPiece = (x: number, y: number) =>
		!pieces || pieces.some((p) => x >= p.x && x < p.x + p.width && y >= p.y && y < p.y + p.height);
	const found: number[] = [];
	for (let y = 0; y < crop.height; y++)
		for (let x = (step - (y % step)) % step; x < crop.width; x += step)
			if (inPiece(x, y)) found.push(y * crop.width + x);
	return found;
}

/** Pure: how many sampled pixels differ with the crop laid at a place; it stops beyond `worst`. */
function unlike([wide, crop]: Picture[], at: PicturePlace, on: number[], worst: number) {
	let count = 0;
	for (const index of on) {
		const [x, y] = [index % crop.width, Math.floor(index / crop.width)];
		const [a, b] = [index * 4, ((y + at.y) * wide.width + x + at.x) * 4];
		const apart = Math.max(
			Math.abs(crop.data[a] - wide.data[b]),
			Math.abs(crop.data[a + 1] - wide.data[b + 1]),
			Math.abs(crop.data[a + 2] - wide.data[b + 2])
		);
		if (apart > channelGap && ++count > worst) return count;
	}
	return count;
}

/**
 * Pure: where the crop lies in a wider picture of the same design: the place most like it, and
 * of equally like places the one nearest `at`, where the plan cut it. A picture too small to
 * hold the crop anywhere keeps `at`.
 */
export function likestPlace(
	wide: Picture,
	crop: Picture,
	at: PicturePlace,
	pieces?: DesignBox[]
): PicturePlace {
	const places: PicturePlace[] = [];
	for (let y = 0; y <= wide.height - crop.height; y++)
		for (let x = 0; x <= wide.width - crop.width; x++) places.push({ x, y });
	const far = (place: PicturePlace) => Math.abs(place.x - at.x) + Math.abs(place.y - at.y);
	places.sort((one, other) => far(one) - far(other));
	const on = samples(crop, pieces);
	let best = { place: at, count: Number.POSITIVE_INFINITY };
	for (const place of places) {
		const count = unlike([wide, crop], place, on, best.count);
		if (count < best.count) best = { place, count };
		if (count === 0) break;
	}
	return best.place;
}

/** Pure: a picture cut at a place to a size; what lies outside the picture is white. */
export function cutPicture(
	wide: Picture,
	place: PicturePlace,
	size: { width: number; height: number }
): Picture {
	const { width, height } = size;
	const data = new Uint8Array(width * height * 4).fill(255);
	const [left, right] = [Math.max(0, -place.x), Math.min(width, wide.width - place.x)];
	for (let y = Math.max(0, -place.y); y < height && y + place.y < wide.height; y++) {
		if (left >= right) break;
		const from = ((y + place.y) * wide.width + left + place.x) * 4;
		data.set(wide.data.subarray(from, from + (right - left) * 4), (y * width + left) * 4);
	}
	return { width, height, data };
}
