import { readFileSync } from 'node:fs';
import { copyFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
	judgePicture,
	readDesignProof
} from '../../../src/commands/development-tooling/build-command/part-tester/partPicture';
import { pngPixels } from '../../../src/commands/development-tooling/build-command/part-tester/pngPixels';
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
import { dab, flat, png, rounded, tones } from './partPictureDraw';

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
