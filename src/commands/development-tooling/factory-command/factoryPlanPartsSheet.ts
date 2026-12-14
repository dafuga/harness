// @harness-uid u_dnm3nrtzit
import { PNG } from 'pngjs';
import { z } from 'zod';

const id = z.string().trim().min(1).max(160);
const records = z.record(z.string(), z.unknown());
const sheet = z.object({
	parts: z.array(id).min(1).max(200),
	captures: z
		.array(z.object({ id, png: z.string().min(1), format: z.literal('png').optional() }))
		.min(1)
		.max(64),
	crops: records
});
const size = z.number().int().positive();
const box = z.object({
	x: z.number().int().nonnegative(),
	y: z.number().int().nonnegative(),
	width: size,
	height: size,
	artboardId: id.optional()
});
const pixelLimit = 32_000_000;
const margin = 24;
const rowGap = 72;

function invalid(reason: string): never {
	throw Object.assign(new Error('Invalid plan parts sheet: ' + reason), {
		code: 'E_BAD_ACTION_REQUEST'
	});
}

function images(captures: z.infer<typeof sheet>['captures']) {
	const boards = new Map<string, PNG>();
	let remaining = pixelLimit;
	for (const capture of captures) {
		if (boards.has(capture.id)) invalid('duplicate artboard');
		if (capture.png.length > 45_000_000) invalid('artboard too large');
		const bytes = Buffer.from(capture.png, 'base64');
		if (bytes.length < 33 || bytes.toString('base64') !== capture.png) invalid('invalid capture');
		const pixels = bytes.readUInt32BE(16) * bytes.readUInt32BE(20);
		if (!pixels || pixels > remaining) invalid('invalid artboard dimensions');
		remaining -= pixels;
		boards.set(capture.id, PNG.sync.read(bytes, { checkCRC: true }));
	}
	return boards;
}

function matchParts(content: unknown) {
	const { parts, captures, crops } = sheet.parse(content);
	if (new Set(parts).size !== parts.length) invalid('duplicate part');
	const boards = images(captures);
	const shared = records.parse(crops['shared components'] ?? {});
	return parts.map((part) => {
		const matches = [crops, shared].filter((group) => Object.hasOwn(group, part));
		if (matches.length !== 1) invalid('missing or ambiguous crop for ' + part);
		return matchCrop(part, matches[0][part], boards);
	});
}

function matchCrop(part: string, value: unknown, boards: Map<string, PNG>) {
	const { x, y, width, height, artboardId } = box.parse(value);
	const source = artboardId ?? (boards.size === 1 ? boards.keys().next().value : undefined);
	const image = source && boards.get(source);
	if (!image) invalid('missing or ambiguous artboard for ' + part);
	if (x + width > image.width || y + height > image.height)
		invalid('crop outside artboard for ' + part);
	if (width === image.width && height === image.height) invalid('whole artboard for ' + part);
	return { part, image, x, y, width, height };
}

// Five columns of seven pixels per glyph. No browser, platform fonts or external resources.
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_.:/ ';
const glyphs = [
	'7e1111117e',
	'7f49494936',
	'3e41414122',
	'7f4141221c',
	'7f49494941',
	'7f09090901',
	'3e4149497a',
	'7f0808087f',
	'00417f4100',
	'2040413f01',
	'7f08142241',
	'7f40404040',
	'7f020c027f',
	'7f0408107f',
	'3e4141413e',
	'7f09090906',
	'3e4151215e',
	'7f09192946',
	'2649494932',
	'01017f0101',
	'3f4040403f',
	'1f2040201f',
	'7f2018207f',
	'6314081463',
	'0304780403',
	'6151494543',
	'3e5149453e',
	'00427f4000',
	'4261514946',
	'2141454b31',
	'1814127f10',
	'2745454539',
	'3c4a494930',
	'0171090503',
	'3649494936',
	'064949291e',
	'0808080808',
	'4040404040',
	'0060600000',
	'0036360000',
	'2010080402',
	'0000000000'
];

function rect(image: PNG, [x, y, w, h]: [number, number, number, number], rgb: string) {
	const color = Buffer.from(rgb + 'ff', 'hex');
	for (let j = y; j < y + h; j++) {
		const start = (j * image.width + x) * 4;
		image.data.fill(color, start, start + w * 4);
	}
}

function label(image: PNG, text: string, [x, y]: [number, number], color: string) {
	for (const letter of text.toUpperCase()) {
		const bits = Buffer.from(glyphs[alphabet.indexOf(letter)] ?? '0201510906', 'hex');
		for (let col = 0; col < 5; col++) {
			for (let row = 0; row < 7; row++) {
				if (bits[col] & (1 << row)) rect(image, [x + col * 2, y + row * 2, 2, 2], color);
			}
		}
		x += 12;
	}
}

/** Assemble only matched source rectangles at native resolution in saved plan order. */
export function factoryPlanPartsSheet(content: unknown): string {
	const rows = matchParts(content);
	const width =
		2 * margin +
		Math.max(
			360,
			...rows.map((row) => Math.max(row.width, 60 + 12 * row.part.toUpperCase().length))
		);
	const height = 64 + rows.reduce((sum, row) => sum + row.height + rowGap, 0);
	if (width * height > pixelLimit) invalid('sheet too large');
	const image = new PNG({ width, height });
	rect(image, [0, 0, width, height], 'f0f4f8');
	rect(image, [0, 0, width, 64], '122437');
	label(image, 'PLAN PARTS / ' + rows.length, [margin, 24], 'ecf9fc');
	let y = 64;
	for (const [i, row] of rows.entries()) {
		label(image, String(i + 1).padStart(2, '0'), [margin, y + 24], '00746f');
		label(image, row.part, [margin + 54, y + 24], '122437');
		PNG.bitblt(row.image, image, row.x, row.y, row.width, row.height, margin, y + 52);
		y += row.height + rowGap;
	}
	return PNG.sync.write(image).toString('base64');
}
