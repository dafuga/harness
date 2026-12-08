import { deflateSync } from 'node:zlib';
import type {
	PartPicture,
	Picture,
	Rgb
} from '../../../src/commands/development-tooling/build-command/part-tester/partPicture.types';
import type { DrawnPart } from './partPictureDraw.types';

/** The room a drawn part has around it, as a plan crop has around its part. */
export const drawnRoom = 4;

export const tones = {
	page: [242, 245, 250] as Rgb,
	soft: [246, 231, 180] as Rgb,
	line: [226, 194, 98] as Rgb,
	ink: [107, 74, 0] as Rgb,
	dark: [117, 82, 0] as Rgb,
	white: [255, 255, 255] as Rgb,
	// Run hlgx82's selected pill and its track: 7.8 from the pill in the design crop, 8.1 as built.
	pill: [250, 252, 254] as Rgb,
	track: [227, 230, 234] as Rgb,
	builtTrack: [226, 229, 233] as Rgb,
	// The soft shadow of that pill on the page: 13 from it, where a letter is 78.
	shade: [205, 208, 213] as Rgb
};

/** A picture of one flat colour. */
export function flat(width: number, height: number, colour: Rgb): Picture {
	const data = new Uint8Array(width * height * 4);
	for (let i = 0; i < width * height; i++) data.set([...colour, 255], i * 4);
	return { width, height, data };
}

/** Paint the pixels of a picture that `inside` accepts. */
export function dab(picture: Picture, colour: Rgb, inside: (x: number, y: number) => boolean) {
	for (let y = 0; y < picture.height; y++)
		for (let x = 0; x < picture.width; x++)
			if (inside(x, y)) picture.data.set([...colour, 255], (y * picture.width + x) * 4);
	return picture;
}

/** Inside a box with round corners of radius `round`. */
export const rounded =
	(left: number, top: number, [width, height]: number[], round: number) =>
	(x: number, y: number) => {
		if (x < left || y < top || x >= left + width || y >= top + height) return false;
		const across = Math.max(left + round - x - 0.5, x + 0.5 - (left + width - round), 0);
		const down = Math.max(top + round - y - 0.5, y + 0.5 - (top + height - round), 0);
		return Math.hypot(across, down) <= round;
	};

/** A part on a backdrop with four pixels of room, as a plan crop or the tester's picture has. */
export function drawPart({ size, back = tones.page, fill, border, round = 0, ink }: DrawnPart) {
	const [width, height] = size;
	const picture = flat(width + 2 * drawnRoom, height + 2 * drawnRoom, back);
	const at = drawnRoom;
	if (border) dab(picture, border, rounded(at, at, size, round));
	const inner = border ? 1 : 0;
	const core = [width - 2 * inner, height - 2 * inner];
	if (fill) dab(picture, fill, rounded(at + inner, at + inner, core, Math.max(0, round - inner)));
	if (ink) {
		const [left, top] = [at + ink[0], at + ink[1]];
		dab(picture, tones.ink, rounded(left, top, [ink[2], ink[3]], 0));
	}
	const part: PartPicture = { ...picture, box: { x: at, y: at, width, height } };
	return part;
}

/**
 * A part of two flat areas, a pill on the left of its track, with the one column of mixed
 * colour that antialiasing draws where they meet: 2.5% of the part.
 */
export function halves(left: Rgb, right: Rgb): PartPicture {
	const mix = left.map((value, i) => Math.round((value + right[i]) / 2)) as Rgb;
	const picture = dab(flat(40, 10, left), right, (x) => x >= 20);
	dab(picture, mix, (x) => x === 19);
	return { ...picture, box: { x: 0, y: 0, width: 40, height: 10 } };
}

/**
 * A label drawn straight on the page, as in run hlgx82's toolbar, with the faint band the soft
 * shadow of a selected pill leaves left of it in the design crop, `shadow` pixels wide.
 */
export function shadowed(shadow: number): PartPicture {
	const part = drawPart({ size: [120, 30], ink: [40, 10, 60, 8] });
	const [left, top] = [drawnRoom + 40 - shadow, drawnRoom + 10];
	dab(part, tones.shade, rounded(left, top, [shadow, 8], 0));
	return part;
}

/** A part with room above it alone, as the crop of a toolbar at the edge of its dialog has. */
export function roomAbove(height: number): PartPicture {
	const picture = flat(100, height + drawnRoom, tones.page);
	return { ...picture, box: { x: 0, y: drawnRoom, width: 100, height } };
}

const chunk = (type: string, body: Buffer) => {
	const head = Buffer.alloc(8);
	head.writeUInt32BE(body.length, 0);
	head.write(type, 4, 'latin1');
	return Buffer.concat([head, body, Buffer.alloc(4)]);
};

/** A PNG of 8 bits a channel from filtered rows, each led by its filter byte. */
export function png(width: number, colourType: number, rows: number[][]): Buffer {
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(rows.length, 4);
	header.set([8, colourType, 0, 0, 0], 8);
	const packed = deflateSync(Buffer.from(rows.flat()));
	const mark = Buffer.from('89504e470d0a1a0a', 'hex');
	const none = Buffer.alloc(0);
	return Buffer.concat([mark, chunk('IHDR', header), chunk('IDAT', packed), chunk('IEND', none)]);
}
