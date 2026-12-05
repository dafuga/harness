// @harness-uid u_kw7hf3onif
import { crc32, deflateSync } from 'node:zlib';
import type { Picture } from './partPicture.types';

const signature = Buffer.from('89504e470d0a1a0a', 'hex');

/** One chunk of a PNG: its length, its name and body, and the checksum a reader verifies. */
function chunk(type: string, body: Buffer): Buffer {
	const named = Buffer.concat([Buffer.from(type, 'latin1'), body]);
	const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
	length.writeUInt32BE(body.length);
	sum.writeUInt32BE(crc32(named));
	return Buffer.concat([length, named, sum]);
}

/**
 * Pure: pixels as a PNG file, the reverse of `pngPixels`: red, green, blue and alpha at 8 bits
 * a channel, rows unfiltered. Written with the standard library alone, as the pixels are read,
 * so the tester needs no image package.
 */
export function pngBytes({ width, height, data }: Picture): Buffer {
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header.set([8, 6, 0, 0, 0], 8);
	const stride = width * 4;
	const rows = Buffer.alloc((stride + 1) * height);
	for (let y = 0; y < height; y++)
		rows.set(data.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
	const packed = deflateSync(rows);
	const none = Buffer.alloc(0);
	return Buffer.concat([
		signature,
		chunk('IHDR', header),
		chunk('IDAT', packed),
		chunk('IEND', none)
	]);
}
