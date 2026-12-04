import { describe, expect, test } from 'vitest';
import { pngPixels } from '../../../src/commands/development-tooling/build-command/part-tester/pngPixels';
import { png } from './partPictureDraw';

const chunk = (type: string, body: number[]) => {
	const head = Buffer.alloc(8);
	head.writeUInt32BE(body.length, 0);
	head.write(type, 4, 'latin1');
	return Buffer.concat([head, Buffer.from(body), Buffer.alloc(4)]);
};

/** Where the chunks after a PNG's header start: its signature, then the 13-byte IHDR chunk. */
const afterHeader = 8 + 12 + 13;

/** The page, a border line and ink, as the palette of a crop with few colours lists them. */
const colours = [
	[242, 245, 250],
	[210, 214, 220],
	[13, 26, 38]
];

/**
 * An indexed PNG (colour type 3) as an image tool saves a crop of few colours: each row its
 * filter byte and then palette indexes of `depth` bits, the palette (PLTE) before the rows and,
 * when some colours are not opaque, the alpha of the first of them (tRNS).
 */
function indexed(
	width: number,
	rows: number[][],
	{
		palette = colours,
		alphas,
		depth = 8
	}: { palette?: number[][]; alphas?: number[]; depth?: number }
) {
	const bytes = png(width, 3, rows);
	bytes[24] = depth;
	const told = [
		...(palette.length ? [chunk('PLTE', palette.flat())] : []),
		...(alphas ? [chunk('tRNS', alphas)] : [])
	];
	return Buffer.concat([bytes.subarray(0, afterHeader), ...told, bytes.subarray(afterHeader)]);
}

/** The same picture saved as RGBA: every index written out as its colour and its alpha. */
function truecolour(width: number, indexes: number[][], alphas: number[] = []) {
	const rows = indexes.map((row) => [
		0,
		...row.flatMap((index) => [...colours[index], alphas[index] ?? 255])
	]);
	return [...pngPixels(png(width, 6, rows)).data];
}

describe('a design crop saved as an indexed PNG', () => {
	test('gives the pixels of the same picture saved as RGBA', () => {
		// The Members page header crop (plan run-yksjqL, layout-page-header.png, 266x34) was saved
		// with a palette. The tester refused it, "no design picture to prove this part against:
		// layout-page-header.png: unsupported PNG (depth 8, colour type 3)", and the part failed
		// the picture check before any worker was called.
		const rows = [
			[0, 0, 1, 2],
			// The Sub filter adds the index to the left: 1, 1+1, 2+0.
			[1, 1, 1, 0]
		];
		const read = pngPixels(indexed(3, rows, {}));
		expect(read).toMatchObject({ width: 3, height: 2 });
		const drawn = [
			[0, 1, 2],
			[1, 2, 2]
		];
		expect([...read.data]).toEqual(truecolour(3, drawn));
	});

	test('reads the alpha of the palette’s first colours, and the rest as opaque', () => {
		const alphas = [0, 128];
		const read = pngPixels(indexed(3, [[0, 0, 1, 2]], { alphas }));
		expect([...read.data]).toEqual(truecolour(3, [[0, 1, 2]], alphas));
		expect([...read.data].filter((_, at) => at % 4 === 3)).toEqual([0, 128, 255]);
	});

	test('reads indexes packed 4, 2 or 1 bits to a pixel, from the high bits of each byte', () => {
		// 2 bits: 00 01 10 01 | 00 and six bits that are no pixel.
		const two = pngPixels(indexed(5, [[0, 0b00011001, 0b00111111]], { depth: 2 }));
		expect([...two.data]).toEqual(truecolour(5, [[0, 1, 2, 1, 0]]));
		const four = pngPixels(indexed(3, [[0, 0x21, 0x0f]], { depth: 4 }));
		expect([...four.data]).toEqual(truecolour(3, [[2, 1, 0]]));
		// 1 bit: 1011 0001 | 1 and seven bits that are no pixel; a second row follows it.
		const bits = [
			[0, 0b10110001, 0b10000000],
			[0, 0b00000000, 0b11111111]
		];
		const one = pngPixels(indexed(9, bits, { depth: 1, palette: colours.slice(0, 2) }));
		expect([...one.data]).toEqual(
			truecolour(9, [
				[1, 0, 1, 1, 0, 0, 0, 1, 1],
				[0, 0, 0, 0, 0, 0, 0, 0, 1]
			])
		);
	});

	test('one without its palette, or naming a colour its palette lacks, is refused in words', () => {
		expect(() => pngPixels(indexed(1, [[0, 0]], { palette: [] }))).toThrow(
			'the indexed PNG has no palette'
		);
		expect(() => pngPixels(indexed(2, [[0, 1, 3]], {}))).toThrow(
			'the PNG palette of 3 colours has no colour 3'
		);
		// Sixteen bits are no index: the standard allows a palette at most 8 bits to a pixel.
		expect(() => pngPixels(indexed(1, [[0, 0, 0]], { depth: 16 }))).toThrow(
			'unsupported PNG (depth 16, colour type 3)'
		);
	});
});
