import { readFileSync } from 'node:fs';
import { copyFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
	judgePicture,
	readDesignProof
} from '../../../src/commands/development-tooling/build-command/part-tester/partPicture';
import { ownBorder } from '../../../src/commands/development-tooling/build-command/part-tester/partPictureBorder';
import { pngPixels } from '../../../src/commands/development-tooling/build-command/part-tester/pngPixels';
import { pictureFacts } from '../../../src/commands/development-tooling/build-command/part-tester/pictureFacts';
import { pictureFrame } from '../../../src/commands/development-tooling/build-command/part-tester/pictureFrame';
import type {
	PartPicture,
	Rgb
} from '../../../src/commands/development-tooling/build-command/part-tester/partPicture.types';
import type {
	PartJudgeInput,
	PartReport
} from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { createTempDirectory } from '../../support/temporary';
import { dab, drawPart, flat, png, rounded, tones } from './partPictureDraw';

/** The line between two rows of a list, as the Reminders design draws it. */
const line: Rgb = [210, 214, 220];
const [width, height, top] = [578, 58, 4];
/** Build 7xrmt52eqv's own design crop of ReminderRow. */
const crop = 'test/commands/build-command/fixtures/hub-reminders-page/reminder-row.png';
const box = { x: 0, y: top, width, height };

/** A built row: a full-width straight line on each of the given rows, nothing else. */
function listRow(lines: number[]): PartPicture {
	const picture = flat(width, top + height, tones.page);
	for (const at of lines) dab(picture, line, rounded(0, at, [width, 1], 0));
	return { ...picture, box };
}

const encoded = ({ data, width: wide, height: tall }: PartPicture) =>
	png(
		wide,
		6,
		Array.from({ length: tall }, (_, y) => [0, ...data.subarray(y * wide * 4, (y + 1) * wide * 4)])
	);

/** It shows the neighbour's line, pulled into the box by outward rounding, and the row's own. */
const design: PartPicture = { ...pngPixels(readFileSync(crop)), box };
const bottomOnly = { bottom: { width: 1, line: 'solid', colour: `rgb(${line.join(',')})` } };

let folder: string;
beforeAll(async () => {
	folder = await createTempDirectory('straight-lines-');
	await copyFile(crop, join(folder, 'row.png'));
	// The plan's record of where it cut the crop: the row's box starts four pixels down.
	const cuts = [{ file: 'row.png', x: 0, y: 0 }];
	await writeFile(join(folder, 'run.json'), JSON.stringify({ crops: cuts }));
});
afterAll(() => rm(folder, { recursive: true, force: true }));

/** The picture proof of a built row that draws the given lines, held against the design. */
async function judged(border: object | undefined, lines: number[]) {
	const input = {
		picture: { crop: join(folder, 'row.png'), must: true },
		rows: { part: 'ReminderRow', rows: [], box: design.box, style: { border } },
		...{ out: folder, stem: 'row', viewport: { width: 1440, height: 960 } }
	} as unknown as PartJudgeInput;
	const report = { failures: [], notes: [], screenshots: [] } as unknown as PartReport;
	const proof = await readDesignProof(input, report, '1440x960');
	if (!proof) throw new Error(JSON.stringify(report.failures));
	await writeFile(proof.shot, encoded(listRow(lines)));
	proof.seen = design.box;
	return judgePicture(proof, report, { viewport: '1440x960' });
}

const borderSaid = (failures: { expected: string }[]) =>
	failures.filter(({ expected }) => expected.startsWith('a border '));

describe('a list row between two straight separator lines', () => {
	test('is not read as a rounded frame on all four sides', () => {
		const frame = pictureFrame(design, tones.page, tones.page);
		expect(frame.sides).toEqual(['top', 'bottom']);
		expect(frame.radius).toBeUndefined();
	});

	test('passes a built row that draws its own bottom line', async () => {
		expect(borderSaid(await judged(bottomOnly, [top + height - 1]))).toEqual([]);
	});

	test('still fails a built row that draws no line', async () => {
		expect(borderSaid(await judged(bottomOnly, []))).toHaveLength(1);
	});

	test('still asks for both lines of a row whose own style draws both', async () => {
		const both = { top: bottomOnly.bottom, bottom: bottomOnly.bottom };
		expect(borderSaid(await judged(both, [top + height - 1]))).toHaveLength(1);
	});
});

/** Judge a custom design picture against a built picture using the part's declared border style. */
async function judgePictures(
	stem: string,
	designPic: PartPicture,
	builtPic: PartPicture,
	border?: object
) {
	const designFile = join(folder, `${stem}-design.png`);
	await writeFile(designFile, encoded(designPic));
	const input = {
		picture: { crop: designFile, must: true },
		rows: { part: stem, rows: [], box: designPic.box, style: { border } },
		...{ out: folder, stem, viewport: { width: 1440, height: 960 } }
	} as unknown as PartJudgeInput;
	const report = { failures: [], notes: [], screenshots: [] } as unknown as PartReport;
	const proof = await readDesignProof(input, report, '1440x960');
	if (!proof) throw new Error(JSON.stringify(report.failures));
	await writeFile(proof.shot, encoded(builtPic));
	proof.seen = builtPic.box;
	return judgePicture(proof, report, { viewport: '1440x960' });
}

const edge = bottomOnly.bottom;

describe('real bordered cards and full-border rows keep all sides required', () => {
	const fullStyle = { width: 1, line: 'solid', colour: `rgb(${line.join(',')})` };

	test('boxed card: 4-sided rounded or square card still fails when built with only bottom line', async () => {
		const card = drawPart({ size: [180, 90], fill: tones.white, border: line, round: 8 });
		const builtBottom = drawPart({ size: [180, 90], fill: tones.white });
		dab(builtBottom, line, rounded(4, 93, [180, 1], 0));
		expect(borderSaid(await judgePictures('card-round', card, builtBottom, fullStyle))).toHaveLength(
			1
		);
		const squareCard = drawPart({ size: [180, 90], fill: tones.page, border: line, round: 0 });
		expect(pictureFrame(squareCard, tones.page, tones.page).sides).toEqual([
			'top',
			'right',
			'bottom',
			'left'
		]);
		expect(
			borderSaid(await judgePictures('card-square', squareCard, builtBottom, fullStyle))
		).toHaveLength(1);
	});

	test('boxed card with accent top border keeps all four sides through ownBorder', () => {
		const accentCard = drawPart({ size: [180, 90], fill: tones.white, border: line, round: 0 });
		dab(accentCard, tones.line, rounded(4, 4, [180, 2], 0));
		const facts = pictureFacts(accentCard);
		const accentStyle = {
			top: { width: 2, line: 'solid', colour: `rgb(${tones.line.join(',')})` },
			right: edge,
			bottom: edge,
			left: edge
		};
		expect(ownBorder(facts, accentStyle).frame.sides).toEqual(['top', 'right', 'bottom', 'left']);
	});

	test('row with full border still fails when built row draws only bottom divider', async () => {
		const fullRow = drawPart({ size: [width, height], fill: tones.page, border: line, round: 0 });
		const builtRow = drawPart({ size: [width, height], fill: tones.page });
		dab(builtRow, line, rounded(4, 4 + height - 1, [width, 1], 0));
		const perSide = { top: edge, right: edge, bottom: edge, left: edge };
		expect(borderSaid(await judgePictures('row-full', fullRow, builtRow, perSide))).toHaveLength(1);
	});
});

describe('divider-only lists and dark theme', () => {
	test('divider-only list without per-side style keeps straight lines and fails when built draws none', async () => {
		expect(borderSaid(await judged(undefined, []))).toHaveLength(1);
	});

	test('dark theme: list row keeps straight divider and boxed card keeps all four sides', () => {
		const darkSurface: Rgb = [16, 31, 45];
		const darkBorder: Rgb = [44, 66, 89];
		const darkRow = flat(width, top + height, darkSurface);
		dab(darkRow, darkBorder, rounded(0, 0, [width, 1], 0));
		dab(darkRow, darkBorder, rounded(0, top + height - 1, [width, 1], 0));
		const rowFrame = pictureFrame({ ...darkRow, box }, darkSurface, darkSurface);
		expect(rowFrame.sides).toEqual(['bottom']);
		expect(rowFrame.radius).toBeUndefined();
		const darkCard = drawPart({
			size: [180, 90],
			back: darkSurface,
			fill: [20, 39, 58],
			border: darkBorder,
			round: 8
		});
		expect(pictureFrame(darkCard, [20, 39, 58], darkSurface).sides).toEqual([
			'top',
			'right',
			'bottom',
			'left'
		]);
	});
});
