// @harness-uid u_kw7hf3onif
import { inflateSync } from 'node:zlib';
import type { Picture } from './partPicture.types';

const signature = '89504e470d0a1a0a';
/** Bytes per pixel of the colour types a browser screenshot uses: grey, RGB, grey+alpha, RGBA. */
const channels: Record<number, number> = { 0: 1, 2: 3, 4: 2, 6: 4 };

/** The PNG's header and its packed pixel rows, joined from its chunks. */
function chunks(bytes: Buffer) {
	if (bytes.subarray(0, 8).toString('hex') !== signature) throw new Error('not a PNG file');
	const packed: Buffer[] = [];
	let header: Buffer | undefined;
	for (let at = 8; at + 8 <= bytes.length; ) {
		const length = bytes.readUInt32BE(at);
		const type = bytes.toString('latin1', at + 4, at + 8);
		const body = bytes.subarray(at + 8, at + 8 + length);
		if (type === 'IHDR') header = body;
		if (type === 'IDAT') packed.push(body);
		at += length + 12;
	}
	if (!header) throw new Error('the PNG has no header');
	return { header, packed: Buffer.concat(packed) };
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
 * Pure: the pixels of a PNG as a browser writes it (8 bits a channel, not interlaced), decoded
 * with the standard library alone so the tester needs no image package.
 */
export function pngPixels(bytes: Buffer): Picture {
	const { header, packed } = chunks(bytes);
	const [width, height] = [header.readUInt32BE(0), header.readUInt32BE(4)];
	const step = channels[header[9]];
	if (header[8] !== 8 || !step || header[12] !== 0)
		throw new Error(`unsupported PNG (depth ${header[8]}, colour type ${header[9]})`);
	const raw = inflateSync(packed);
	const data = new Uint8Array(width * height * 4);
	const stride = width * step;
	let before: Buffer | undefined;
	for (let y = 0; y < height; y++) {
		const start = y * (stride + 1);
		const row = raw.subarray(start + 1, start + 1 + stride);
		plain(row, before, raw[start], step);
		before = row;
		for (let x = 0; x < width; x++) data.set(rgba(row, x * step, step), (y * width + x) * 4);
	}
	return { width, height, data };
}
