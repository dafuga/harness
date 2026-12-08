import { describe, expect, test } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { withCrops } from '../../../src/commands/development-tooling/build-command/buildPartCrops';
import {
	askedCrop,
	boxInCrop,
	unjudgedPicture
} from '../../../src/commands/development-tooling/build-command/part-tester/partPicture';
import {
	colourName,
	paint,
	palette,
	rgbGap,
	tones as count
} from '../../../src/commands/development-tooling/build-command/part-tester/pictureColour';
import { pictureDifference } from '../../../src/commands/development-tooling/build-command/part-tester/pictureDifference';
import { pictureFacts } from '../../../src/commands/development-tooling/build-command/part-tester/pictureFacts';
import { pngPixels } from '../../../src/commands/development-tooling/build-command/part-tester/pngPixels';
import {
	declaredSize,
	readDesignViewport
} from '../../../src/commands/development-tooling/build-command/designViewport';
import { createTempDirectory } from '../../support/temporary';
import { dab, drawPart, flat, halves, png, rounded, tones } from './partPictureDraw';

const ring = ['top', 'right', 'bottom', 'left'];
const button = { fill: tones.soft, border: tones.line, round: 8 };

describe('a PNG read with the standard library alone', () => {
	test('RGBA and filtered RGB rows give the same pixels a browser wrote', () => {
		const plain = pngPixels(png(2, 6, [[0, 10, 20, 30, 255, 40, 50, 60, 128]]));
		expect(plain).toMatchObject({ width: 2, height: 1 });
		expect([...plain.data]).toEqual([10, 20, 30, 255, 40, 50, 60, 128]);
		// Row filters: Sub adds the pixel to the left, Up the one above, Paeth the nearest of three.
		const rows = [
			[1, 10, 20, 30, 5, 5, 5],
			[2, 1, 1, 1, 1, 1, 1],
			[4, 1, 1, 1, 1, 1, 1]
		];
		expect([...pngPixels(png(2, 2, rows)).data]).toEqual([
			...[10, 20, 30, 255, 15, 25, 35, 255],
			...[11, 21, 31, 255, 16, 26, 36, 255],
			...[12, 22, 32, 255, 17, 27, 37, 255]
		]);
	});

	test('what is no such PNG is refused in words', () => {
		expect(() => pngPixels(Buffer.from('not a picture'))).toThrow('not a PNG file');
		const deep = png(1, 2, [[0, 1, 2, 3]]);
		deep[24] = 16;
		expect(() => pngPixels(deep)).toThrow('unsupported PNG (depth 16, colour type 2)');
	});
});

describe('colours as a person sees and names them', () => {
	test('a colour is written with its values and a plain name', () => {
		expect(paint(tones.soft)).toBe('rgb(246,231,180) (light yellow)');
		expect(paint(tones.dark)).toBe('rgb(117,82,0) (dark brown)');
		expect(['white', 'page', 'line'].map((name) => colourName(tones[name as 'page']))).toEqual([
			'white',
			'light grey',
			'yellow'
		]);
		expect(colourName([170, 178, 188])).toBe('grey tinted blue');
		expect(colourName([207, 214, 224])).toBe('light grey tinted blue');
		expect(colourName([52, 211, 153])).toBe('green');
	});

	test('near colours are one colour of a palette and far ones are not', () => {
		expect(rgbGap(tones.soft, tones.soft)).toBe(0);
		expect(rgbGap([255, 255, 255], [250, 252, 254])).toBeLessThan(2);
		expect(rgbGap(tones.soft, tones.dark)).toBeGreaterThan(50);
		const picture = dab(flat(10, 10, tones.soft), tones.dark, (x) => x < 3);
		dab(picture, [247, 232, 182], (x, y) => x === 9 && y < 5);
		const seen = palette(count(picture, [{ x: 0, y: 0, width: 10, height: 10 }]));
		expect(seen).toEqual([
			{ rgb: tones.soft, share: 0.7 },
			{ rgb: tones.dark, share: 0.3 }
		]);
	});

	test('two flat areas are two colours on either side of the merge radius, their seam in one', () => {
		for (const part of [tones.track, tones.builtTrack].map((grey) => halves(tones.pill, grey)))
			expect(pictureFacts(part).palette.map(({ share }) => share)).toEqual([0.525, 0.475]);
	});
});

describe('what a person sees of a part in one picture', () => {
	test('a filled, bordered button with round corners', () => {
		const facts = pictureFacts(drawPart({ size: [100, 34], ...button, ink: [20, 12, 60, 10] }));
		expect(facts).toMatchObject({
			...{ width: 100, height: 34, outside: tones.page, background: tones.soft, filled: true },
			...{ frame: { sides: ring, colour: tones.line, corners: 'rounded' }, room: [4, 4, 4, 4] },
			...{ content: { x: 20, y: 12, width: 60, height: 10 }, strong: facts.content }
		});
		expect(facts.frame.radius).toBeGreaterThan(6.5);
		expect(facts.frame.radius).toBeLessThan(9.5);
		expect(facts.palette[0]).toMatchObject({ rgb: tones.soft });
		// 600 pixels of dark brown on light yellow: about two thirds of full contrast each.
		expect(facts.ink).toBeGreaterThan(300);
		expect(facts.ink).toBeLessThan(420);
	});

	test('a pill, a square box, and a part that draws no frame at all', () => {
		const pill = pictureFacts(drawPart({ size: [60, 24], ...button, round: 12 }));
		expect(pill.frame).toMatchObject({ sides: ring, corners: 'pill' });
		const square = pictureFacts(drawPart({ size: [60, 24], fill: tones.dark }));
		expect(square.frame).toEqual({ sides: [], radius: 0, corners: 'square' });
		expect(square).toMatchObject({ background: tones.dark, filled: true });
		const bare = pictureFacts(drawPart({ size: [60, 24], ink: [0, 6, 14, 12] }));
		expect(bare).toMatchObject({ background: tones.page, filled: false, frame: { sides: [] } });
	});

	test('a line along one whole side is a border; a stroke that touches the edge is not', () => {
		const header = drawPart({ size: [200, 40] });
		dab(header, tones.line, rounded(4, 43, [200, 1], 0));
		expect(pictureFacts(header).frame).toEqual({ sides: ['bottom'], colour: tones.line });
		// The icon of a tight tag: a ring at the left edge, as run 153's Frequency tag has.
		const tag = drawPart({ size: [50, 16] });
		dab(tag, tones.ink, (x, y) => Math.abs(Math.hypot(x - 10, y - 12) - 5) < 1);
		expect(pictureFacts(tag).frame.sides).toEqual([]);
	});

	test('a part that fills its picture is read from its own edges', () => {
		const whole = dab(flat(80, 60, tones.white), tones.line, (x) => x === 0);
		const facts = pictureFacts({ ...whole, box: { x: 0, y: 0, width: 80, height: 60 } });
		expect(facts.outside).toBeUndefined();
		expect(facts).toMatchObject({ filled: true, frame: { sides: ['left'], colour: tones.line } });
	});
});

describe('two pictures of a part held against each other', () => {
	const grounds = { design: tones.soft, built: tones.soft };
	const text = (left: number, top: number) =>
		drawPart({ size: [100, 34], ...button, ink: [left, top, 60, 3] });

	test('content a pixel or two off still matches; further off or of another colour does not', () => {
		expect(pictureDifference(text(20, 12), text(20, 12), grounds).difference).toBe(0);
		expect(pictureDifference(text(20, 12), text(22, 14), grounds).difference).toBe(0);
		const moved = pictureDifference(text(20, 12), text(20, 20), grounds);
		expect(moved.difference).toBeGreaterThan(0.3);
		expect(moved.where).toEqual({ x: 20, y: 12, width: 60, height: 3 });
		const dark = drawPart({ size: [100, 34], fill: tones.dark, round: 8 });
		const other = pictureDifference(text(20, 12), dark, { design: tones.soft, built: tones.dark });
		expect(other.difference).toBeGreaterThan(0.4);
	});

	test('pictures a pixel apart in size are held middle to middle', () => {
		const small = drawPart({ size: [98, 33], ...button, ink: [19, 12, 60, 3] });
		expect(pictureDifference(text(20, 12), small, grounds).difference).toBe(0);
	});
});

describe('where the part lies in its crop, and the size the design was measured at', () => {
	test('the plan records where it cut the crop; else the part is in the middle', () => {
		const crop = flat(31, 29, tones.page);
		const box = { x: 984, y: 111, width: 23, height: 21 };
		expect(boxInCrop(crop, box, { x: 980, y: 107 })).toEqual({ ...box, x: 4, y: 4 });
		expect(boxInCrop(crop, box, { x: 984, y: 107 })).toEqual({ ...box, x: 0, y: 4 });
		expect(boxInCrop(crop, box)).toEqual({ ...box, x: 4, y: 4 });
		// A place that would put the part outside its crop is not believed.
		expect(boxInCrop(crop, box, { x: 0, y: 0 })).toEqual({ ...box, x: 4, y: 4 });
		const whole = { x: 0, y: 0, width: 31, height: 29 };
		expect(boxInCrop(crop)).toEqual(whole);
		expect(boxInCrop(crop, { ...box, width: 40 })).toEqual(whole);
	});

	test('the size is the one the plan recorded, else the one the artboard declares', async () => {
		const board = '<head><meta name="artboard-size" content="1440x960" /></head>';
		expect(declaredSize(board)).toEqual({ width: 1440, height: 960 });
		expect(declaredSize('<head></head>')).toBeUndefined();
		const root = await createTempDirectory('design-viewport-');
		const plan = { name: 'NoSuchPage', folder: 'plan' };
		mkdirSync(join(root, plan.folder));
		// No record and no approved design to read: the size an undeclared artboard is read at.
		expect(await readDesignViewport(root, plan)).toEqual({ width: 1440, height: 900 });
		const render = { html: 'artboard-0.html', viewport: { width: 1280, height: 832 } };
		writeFileSync(join(root, plan.folder, 'artboard-render.json'), JSON.stringify(render));
		expect(await readDesignViewport(root, plan)).toEqual(render.viewport);
		writeFileSync(join(root, plan.folder, 'artboard-render.json'), '{"viewport":{"width":"x"}}');
		expect(await readDesignViewport(root, plan)).toEqual({ width: 1440, height: 900 });
	});
});

describe('the crop a part is held against', () => {
	test('the build fixes the crop a part is held against; by hand its stem names one', () => {
		const rows = {
			parts: [
				{ part: 'Badge', rows: [] },
				{ part: 'Page', rows: [] }
			],
			page: []
		};
		const parts = [
			{ name: 'Badge', image: 'shared-5.png' },
			{ name: 'Page', image: 'artboard-0.png' }
		];
		const fixed = withCrops(rows, parts, (image) => image === 'shared-5.png');
		const none = 'the plan folder does not hold artboard-0.png';
		expect(fixed.parts).toEqual([
			{ part: 'Badge', rows: [], picture: 'shared-5.png' },
			{ part: 'Page', rows: [], unpictured: none }
		]);
		const named = askedCrop('/repo/plan', fixed.parts[0], 'badge');
		expect(named).toEqual({ crop: '/repo/plan/shared-5.png', must: true });
		const marked = askedCrop('/repo/plan', fixed.parts[1], 'badge');
		expect(marked).toEqual({ crop: '/repo/plan/badge.png', must: false, none });
		// Rows that say nothing of pictures: a part tried by hand on an older plan.
		const tried = askedCrop('/repo/plan', rows.parts[1], 'badge');
		expect(tried).toEqual({ crop: '/repo/plan/badge.png', must: false });
		const report = { picture: undefined } as never;
		expect(unjudgedPicture(report, named)).toEqual([]);
		expect(unjudgedPicture(report, marked)).toEqual([]);
		expect(unjudgedPicture(report, tried)).toEqual([
			'note: picture not judged: no design crop badge.png beside the rows.'
		]);
	});
});
