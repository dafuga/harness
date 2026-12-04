import { crc32 } from 'node:zlib';
import { describe, expect, test } from 'vitest';
import { pngBytes } from '../../../src/commands/development-tooling/build-command/part-tester/pngBytes';
import { pngPixels } from '../../../src/commands/development-tooling/build-command/part-tester/pngPixels';
import { dab, flat, rounded, tones } from './partPictureDraw';

/** Every chunk of a PNG: its name, and whether its checksum is the one a reader computes. */
function chunks(bytes: Buffer) {
	const found: [string, boolean][] = [];
	for (let at = 8; at < bytes.length; ) {
		const length = bytes.readUInt32BE(at);
		const named = bytes.subarray(at + 4, at + 8 + length);
		found.push([
			named.toString('latin1', 0, 4),
			bytes.readUInt32BE(at + 8 + length) === crc32(named)
		]);
		at += length + 12;
	}
	return found;
}

describe('pixels written as a PNG', () => {
	const picture = dab(flat(7, 5, tones.page), tones.ink, rounded(2, 1, [3, 2], 0));

	test('the file reads back as the same pixels', () => {
		const read = pngPixels(pngBytes(picture));
		expect([read.width, read.height]).toEqual([7, 5]);
		expect(Buffer.compare(read.data, picture.data)).toBe(0);
	});

	test('it is a whole PNG: signature, header, pixels and end, each with a true checksum', () => {
		const bytes = pngBytes(picture);
		expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
		expect(chunks(bytes)).toEqual([
			['IHDR', true],
			['IDAT', true],
			['IEND', true]
		]);
	});

	test('the same pixels give the same bytes, and other pixels others', () => {
		expect(pngBytes(picture).equals(pngBytes({ ...picture }))).toBe(true);
		expect(pngBytes(picture).equals(pngBytes(flat(7, 5, tones.page)))).toBe(false);
	});
});
