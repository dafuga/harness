import type {
	PartPicture,
	Picture,
	Rgb
} from '../../../src/commands/development-tooling/build-command/part-tester/partPicture.types';
import { dab, flat, tones } from './partPictureDraw';

/** The dimmed page behind a centred dialog, and the light page the tester pictures a part on. */
export const dimmed: Rgb = [130, 132, 135];
export const light: Rgb = [242, 239, 227];
const edge: Rgb = [207, 214, 224];

/** The size of the drawn frame, and how many times larger it is drawn before it is scaled down. */
export const frameSize = [160, 120];
const fine = 4;

/** A block the frame draws: left, top, width and height from its corner, and its colour. */
export type Mark = { box: [number, number, number, number]; colour?: Rgb };

export interface DrawnFrame {
	/** What shows behind the frame outside its round corners. */
	back: Rgb;
	/** The radius of each corner: top left, top right, bottom right, bottom left. */
	radii: number[];
	marks?: Mark[];
	/** The frame draws no border line. */
	bare?: boolean;
	/** The rows from here down are a slot left out of the picture: painted the frame's fill. */
	slot?: number;
}

/** How far a point lies past the start of a round corner, along one side of the box. */
const past = (at: number, size: number, inset: number, round: number) =>
	Math.max(at < size / 2 ? inset + round - at : at - (size - inset - round), 0);

/** Inside a box at `inset` from the picture's edges whose corners each have their own radius. */
const cornered = (radii: number[], inset: number) => (x: number, y: number) => {
	const [width, height] = frameSize.map((size) => size * fine);
	const [px, py] = [x + 0.5, y + 0.5];
	if (Math.min(px, py, width - px, height - py) < inset) return false;
	const corner = (py < height / 2 ? [0, 1] : [3, 2])[px < width / 2 ? 0 : 1];
	const round = Math.max(0, radii[corner] * fine - inset);
	const [across, down] = [past(px, width, inset, round), past(py, height, inset, round)];
	return across * down === 0 || Math.hypot(across, down) <= round;
};

const block =
	([left, top, width, height]: number[]) =>
	(x: number, y: number) =>
		x >= left * fine && y >= top * fine && x < (left + width) * fine && y < (top + height) * fine;

/** The mean of one channel over the `fine` by `fine` pixels drawn for one pixel. */
function mean(large: Picture, x: number, y: number, channel: number): number {
	let sum = 0;
	for (let v = 0; v < fine; v++)
		for (let u = 0; u < fine; u++)
			sum += large.data[((y * fine + v) * large.width + x * fine + u) * 4 + channel];
	return Math.round(sum / (fine * fine));
}

/** Each pixel the mean of the pixels drawn for it: edges mix as a browser's do. */
function scaledDown(large: Picture): Picture {
	const [width, height] = [large.width / fine, large.height / fine];
	const data = new Uint8Array(width * height * 4);
	for (let i = 0; i < width * height * 4; i++)
		data[i] = mean(large, (i >> 2) % width, Math.floor((i >> 2) / width), i % 4);
	return { width, height, data };
}

/**
 * A light frame with a one pixel border, cut tight to its box as the crop of a centred dialog
 * is: outside each round corner the picture shows what lies behind the frame, and nothing else
 * of it. Its edges are mixed pixels, as a browser draws them.
 */
export function tightFrame({ back, radii, marks = [], bare, slot }: DrawnFrame): PartPicture {
	const [width, height] = frameSize;
	const large = flat(width * fine, height * fine, back);
	dab(large, bare ? tones.page : edge, cornered(radii, 0));
	dab(large, tones.page, cornered(radii, fine));
	for (const mark of marks) dab(large, mark.colour ?? tones.ink, block(mark.box));
	if (slot !== undefined) dab(large, tones.page, block([0, slot, width, height - slot]));
	return { ...scaledDown(large), box: { x: 0, y: 0, width, height } };
}

/** A line of text in the frame's header, clear of its corners, and the box it takes. */
export const words: Mark = { box: [30, 16, 60, 10] };
export const wordsBox = { x: 30, y: 16, width: 60, height: 10 };
