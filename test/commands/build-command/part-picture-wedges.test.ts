import { describe, expect, test } from 'vitest';
import { pictureFailures } from '../../../src/commands/development-tooling/build-command/part-tester/partPictureChecks';
import { comparePictures } from '../../../src/commands/development-tooling/build-command/part-tester/pictureDifference';
import { pictureFacts } from '../../../src/commands/development-tooling/build-command/part-tester/pictureFacts';
import type { PartPicture } from '../../../src/commands/development-tooling/build-command/part-tester/partPicture.types';
import { tones } from './partPictureDraw';
import { type DrawnFrame, dimmed, light, tightFrame, words, wordsBox } from './partWedgeFixture';

/** What the picture proof says of a built part held against its design crop. */
const said = (design: PartPicture, built: PartPicture) =>
	pictureFailures(
		{ crop: 'layout-1.png', built: 'built.png', ...comparePictures(design, built) },
		'layout-1.png',
		'1440x960'
	).map((failure) => failure.expected);

/** The design crop shows the dimmed page behind the frame; the tester pictures it on a light one. */
const pair = (frame: Omit<DrawnFrame, 'back'>) => [
	tightFrame({ ...frame, back: dimmed }),
	tightFrame({ ...frame, back: light })
];

/** A dialog frame as the tester holds it: the slot under its header is left out of the picture. */
const dialog = { marks: [words], slot: 40 };
const dark = tones.ink;

describe('what a tight crop shows outside the round corners of its part', () => {
	test('top corners alone: the page behind them is no content, ink or unmatched pixel', () => {
		const [design, built] = pair({ ...dialog, radii: [18, 18, 0, 0] });
		expect(pictureFacts(design).content).toEqual(wordsBox);
		expect(pictureFacts(design).ink).toBe(pictureFacts(built).ink);
		expect(said(design, built)).toEqual([]);
	});

	test('top corners alone, with the border line on all four sides', () => {
		const [design, built] = pair({ marks: [words], radii: [18, 18, 0, 0] });
		expect(pictureFacts(design).content).toEqual(wordsBox);
		expect(said(design, built)).toEqual([]);
	});

	test('one round corner alone', () => {
		const [design, built] = pair({ ...dialog, radii: [18, 0, 0, 0] });
		expect(pictureFacts(design).content).toEqual(wordsBox);
		expect(said(design, built)).toEqual([]);
	});

	test('two corners on one side of a frame without a border line', () => {
		const [design, built] = pair({ ...dialog, bare: true, radii: [0, 18, 18, 0] });
		expect(pictureFacts(design).content).toEqual(wordsBox);
		expect(said(design, built)).toEqual([]);
	});

	test('strokes of the page behind cross most of one corner, as in the new reminder dialog', () => {
		// Dark lines of the page behind run through the top right wedge; its very corner is clear.
		const strokes = [
			{ box: [151, 0, 2, 1] as [number, number, number, number], colour: dark },
			{ box: [153, 1, 4, 3] as [number, number, number, number], colour: dark },
			{ box: [156, 3, 3, 4] as [number, number, number, number], colour: dark }
		];
		const design = tightFrame({ back: dimmed, radii: [14, 14, 14, 14] });
		const crossed = tightFrame({ back: dimmed, radii: [14, 14, 14, 14], marks: strokes });
		// The frame is drawn over them: only what lies outside its corner arc keeps the strokes.
		for (let y = 0; y < 14; y++)
			for (let x = 146; x < 160; x++)
				if (Math.hypot(x + 0.5 - 146, 14 - y - 0.5) <= 14.5)
					crossed.data.set(
						design.data.subarray((y * 160 + x) * 4, (y * 160 + x) * 4 + 4),
						(y * 160 + x) * 4
					);
		expect(pictureFacts(crossed).content).toBeUndefined();
		expect(pictureFacts(crossed).ink).toBe(pictureFacts(design).ink);
	});

	test('all four corners, as before, and they are no unmatched pixels either', () => {
		const [design, built] = pair({ marks: [words], radii: [18, 18, 18, 18] });
		expect(pictureFacts(design).content).toEqual(wordsBox);
		expect(said(design, built)).toEqual([]);
	});
});

describe('what the part itself draws near a corner is still content', () => {
	test('a close button inside a round corner', () => {
		const close = { box: [136, 8, 12, 12] as [number, number, number, number] };
		const [design, built] = pair({ ...dialog, marks: [words, close], radii: [18, 18, 0, 0] });
		const both = { x: 30, y: 8, width: 118, height: 18 };
		expect(pictureFacts(design).content).toEqual(both);
		expect(pictureFacts(built).content).toEqual(both);
		// The same frame built without its close button is told.
		const bare = tightFrame({ ...dialog, back: light, radii: [18, 18, 0, 0] });
		expect(said(design, bare)).toContainEqual(expect.stringContaining('the content (text and'));
	});

	test('a dark badge flush in the square corner of a part with no border', () => {
		const badge = { box: [152, 0, 8, 8] as [number, number, number, number], colour: dark };
		const design = tightFrame({ back: dimmed, bare: true, radii: [0, 0, 0, 0], marks: [badge] });
		expect(pictureFacts(design).content).toEqual({ x: 152, y: 1, width: 7, height: 7 });
		const built = tightFrame({ back: light, bare: true, radii: [0, 0, 0, 0] });
		expect(said(design, built)).toContainEqual(expect.stringContaining('the content (text and'));
	});

	test('a dark badge flush in a square corner of a frame whose other corners are round', () => {
		const badge = { box: [150, 110, 10, 10] as [number, number, number, number], colour: dark };
		const design = tightFrame({ back: dimmed, radii: [18, 18, 0, 0], marks: [words, badge] });
		// From the words to the badge, as far as the border line of the frame.
		expect(pictureFacts(design).content).toEqual({ x: 30, y: 16, width: 126, height: 100 });
	});

	test('a dark square at the very corner of a round frame is not taken for the page behind', () => {
		const badge = { box: [0, 0, 9, 9] as [number, number, number, number], colour: dark };
		const design = tightFrame({ ...dialog, back: light, radii: [0, 18, 0, 0], marks: [badge] });
		const content = pictureFacts(design).content;
		expect(content).toMatchObject({ x: 4, y: 4 });
	});
});
