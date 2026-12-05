// @harness-uid u_kw7hf3onif
import { inflateSync } from 'node:zlib';
import type { Picture } from './partPicture.types';

const signature = '89504e470d0a1a0a';
/** Bytes per pixel of the colour types a browser screenshot uses: grey, RGB, grey+alpha, RGBA. */
const channels: Record<number, number> = { 0: 1, 2: 3, 4: 2, 6: 4 };
/** The colour type of a picture saved with a palette, and the bits one of its pixels may take. */
const indexed = 3;
const indexBits = [1, 2, 4, 8];

/**
 * The PNG's header and its packed pixel rows, joined from its chunks; of an indexed PNG also
 * its palette (PLTE) and the alpha of the palette's first colours (tRNS).
 */
function chunks(bytes: Buffer) {
	if (bytes.subarray(0, 8).toString('hex') !== signature) throw new Error('not a PNG file');
	const packed: Buffer[] = [];
	const first: Record<string, Buffer | undefined> = {};
	for (let at = 8; at + 8 <= bytes.length; ) {
		const length = bytes.readUInt32BE(at);
		const type = bytes.toString('latin1', at + 4, at + 8);
		const body = bytes.subarray(at + 8, at + 8 + length);
		if (type === 'IDAT') packed.push(body);
		else first[type] ??= body;
		at += length + 12;
	}
	const { IHDR: header, PLTE: palette, tRNS: alphas } = first;
	if (!header) throw new Error('the PNG has no header');
	return { header, packed: Buffer.concat(packed), palette, alphas };
}

/** The Paeth predictor of the PNG standard. */
function paeth(left: number, up: number, corner: number) {
	const guess = left + up - corner;
	const [a, b, c] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)];
	if (a <= b && a <= c) return left;
	return b <= c ? up : corner;
}

/** Undo one row's filter in place; `before` is the row above, already plain. */
function plain(row: Buffer, before: Buffer | undefined, filter: number, step: number) {
	for (let i = 0; i < row.length; i++) {
		const left = i >= step ? row[i - step] : 0;
		const up = before ? before[i] : 0;
		const corner = before && i >= step ? before[i - step] : 0;
		const add = [0, left, up, (left + up) >> 1, paeth(left, up, corner)][filter];
		if (add === undefined) throw new Error(`unknown PNG row filter ${filter}`);
		row[i] = (row[i] + add) & 255;
	}
}

/** One pixel as red, green, blue and alpha, from grey, grey with alpha, RGB or RGBA bytes. */
function rgba(row: Buffer, from: number, step: number): number[] {
	if (step === 1) return [row[from], row[from], row[from], 255];
	if (step === 2) return [row[from], row[from], row[from], row[from + 1]];
	return [row[from], row[from + 1], row[from + 2], step === 4 ? row[from + 3] : 255];
}

/**
 * The reader of one pixel of an indexed row. Its index is `depth` bits, packed from the high
 * bits of each byte, and names a palette colour; the alphas list the first colours' alpha and
 * every later colour is opaque.
 */
function paletteReader(depth: number, palette: Buffer | undefined, alphas?: Buffer) {
	if (!palette) throw new Error('the indexed PNG has no palette');
	const colours = Math.floor(palette.length / 3);
	return (row: Buffer, x: number): number[] => {
		const bit = x * depth;
		const index = (row[bit >> 3] >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
		if (index >= colours)
			throw new Error(`the PNG palette of ${colours} colours has no colour ${index}`);
		const from = index * 3;
		return [palette[from], palette[from + 1], palette[from + 2], alphas?.[index] ?? 255];
	};
}

/** How the rows are packed: the bytes a row filter steps by, the bytes of a row, its pixels. */
function rowShape(width: number, { header, palette, alphas }: ReturnType<typeof chunks>) {
	const [depth, type] = [header[8], header[9]];
	const step = type === indexed ? 1 : channels[type];
	const depths = type === indexed ? indexBits : [8];
	if (!step || !depths.includes(depth) || header[12] !== 0)
		throw new Error(`unsupported PNG (depth ${depth}, colour type ${type})`);
	if (type !== indexed)
		return {
			...{ step, stride: width * step },
			pixel: (row: Buffer, x: number) => rgba(row, x * step, step)
		};
	const pixel = paletteReader(depth, palette, alphas);
	return { step, stride: Math.ceil((width * depth) / 8), pixel };
}

/**
 * Pure: the pixels of a PNG as a browser writes it (8 bits a channel) or as an image tool saves
 * a crop of few colours (indexed, with a palette); not interlaced. An indexed picture gives the
 * pixels of the same picture saved as RGBA. Decoded with the standard library alone so the
 * tester needs no image package.
 */
export function pngPixels(bytes: Buffer): Picture {
	const read = chunks(bytes);
	const { header } = read;
	const [width, height] = [header.readUInt32BE(0), header.readUInt32BE(4)];
	const { step, stride, pixel } = rowShape(width, read);
	const raw = inflateSync(read.packed);
	const data = new Uint8Array(width * height * 4);
	let before: Buffer | undefined;
	for (let y = 0; y < height; y++) {
		const start = y * (stride + 1);
		const row = raw.subarray(start + 1, start + 1 + stride);
		plain(row, before, raw[start], step);
		before = row;
		for (let x = 0; x < width; x++) data.set(pixel(row, x), (y * width + x) * 4);
	}
	return { width, height, data };
}
