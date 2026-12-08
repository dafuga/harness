import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
	cutPicture,
	likestPlace,
	reachAround
} from '../../../src/commands/development-tooling/build-command/part-tester/partPictureAlign';
import { designDrift } from '../../../src/commands/development-tooling/build-command/part-tester/partPictureBoard';
import { pngPixels } from '../../../src/commands/development-tooling/build-command/part-tester/pngPixels';
import type { DesignBox as Box } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import type { Picture } from '../../../src/commands/development-tooling/build-command/part-tester/partPicture.types';
import { withTempDir } from '../../support/temporary';
import { browserHere, cardPicture, cardProof, judgedHere as judged } from './partHereFixture';
import { plannedCard, region, taller } from './partHereFixture';
import { tones } from './partPictureDraw';

/** A grey picture with dark boxes drawn on it. */
function drawn(width: number, height: number, boxes: Box[]): Picture {
	const data = new Uint8Array(width * height * 4).fill(240);
	for (const box of boxes)
		for (let y = box.y; y < box.y + box.height; y++)
			data.fill(20, (y * width + box.x) * 4, (y * width + box.x + box.width) * 4);
	return { width, height, data };
}

describe('the region pictured around a plan cut', () => {
	test('reaches 24 pixels each way and stays inside the rendered size', () => {
		const view = { width: 1440, height: 960 };
		expect(reachAround({ x: 1003, y: 135, width: 40, height: 40 }, view)).toEqual({
			clip: { x: 979, y: 111, width: 88, height: 88 },
			at: { x: 24, y: 24 }
		});
		// A cut at the edges of the artboard has no room there, and one over the edge none past it.
		expect(reachAround({ x: 0, y: 5, width: 1440, height: 960 }, view)).toEqual({
			clip: { x: 0, y: 0, width: 1440, height: 965 },
			at: { x: 0, y: 5 }
		});
	});
});

describe('where a crop lies in the wider picture', () => {
	const crop = drawn(40, 40, [{ x: 4, y: 4, width: 32, height: 32 }]);

	test('the part drawn 5px higher here is found there', () => {
		// HubWorkDialog (run-hlgx82): the button the plan cut at 1003,135 lies at 1003,130 here.
		const wide = drawn(88, 88, [{ x: 28, y: 23, width: 32, height: 32 }]);
		const place = likestPlace(wide, crop, { x: 24, y: 24 });
		expect(place).toEqual({ x: 24, y: 19 });
		expect(cutPicture(wide, place, crop).data).toEqual(crop.data);
	});

	test('equally like places keep the one nearest the plan cut', () => {
		const flat = drawn(88, 88, []);
		expect(likestPlace(flat, drawn(40, 40, []), { x: 24, y: 24 })).toEqual({ x: 24, y: 24 });
		// The same part twice, as two rows of a list: the nearer one is the plan's.
		const rows = [
			{ x: 28, y: 3, width: 32, height: 32 },
			{ x: 28, y: 50, width: 32, height: 32 }
		];
		expect(likestPlace(drawn(88, 88, rows), crop, { x: 24, y: 40 })).toEqual({ x: 24, y: 46 });
	});

	test('a crop of separate pieces is placed by its pieces alone', () => {
		const pieces = [{ x: 0, y: 0, width: 40, height: 12 }];
		const top = drawn(40, 40, [{ x: 4, y: 4, width: 32, height: 6 }]);
		const wide = drawn(88, 88, [
			{ x: 28, y: 20, width: 32, height: 6 },
			{ x: 24, y: 36, width: 40, height: 30 }
		]);
		expect(likestPlace(wide, top, { x: 24, y: 24 }, pieces)).toEqual({ x: 24, y: 16 });
	});

	test('a picture too small for the crop keeps the plan cut, white outside it', () => {
		const small = drawn(30, 30, []);
		expect(likestPlace(small, crop, { x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
		const cut = cutPicture(small, { x: -2, y: 28 }, { width: 4, height: 4 });
		expect([...cut.data.subarray(0, 4), ...cut.data.subarray(8, 12)]).toEqual([
			...[255, 255, 255, 255],
			...[240, 240, 240, 240]
		]);
		expect(cut.data[2 * 4 * 4 + 8]).toBe(255);
	});

	test('a dialog-sized crop is placed within a second', () => {
		const box = { x: 10, y: 10, width: 660, height: 700 };
		const big = drawn(680, 720, [box]);
		const wide = drawn(728, 768, [{ ...box, x: 31, y: 43 }]);
		const start = performance.now();
		expect(likestPlace(wide, big, { x: 24, y: 24 })).toEqual({ x: 21, y: 33 });
		const ms = performance.now() - start;
		console.log(`likestPlace 680x720 crop in 728x768: ${ms.toFixed(1)} ms`);
		expect(ms).toBeLessThan(1000);
	});
});

describe('a part this computer draws taller than the plan cut it', () => {
	// HubWorkDialog (run-hlgx82, #1365): the list card the plan cut 584px tall at y 235 is 596px
	// tall at y 229 here. A cut of the crop's size lost its bottom edge, and its corners read 3px.
	const sizeRow =
		'the part 120x300 px, the size the design crop draws it (each side within 2px or 4%)';

	test('the render is cut to the part’s own box here, with the room of its crop', async () => {
		for (const here of [taller(11), taller(60)])
			await withTempDir('part-here-', async (folder) => {
				const { proof } = await cardProof(folder, here);
				const report = { screenshots: [] as string[] };
				const drift = await designDrift(proof, browserHere(here), report);
				const whole = cardPicture(here);
				expect(drift?.picture.box).toEqual(whole.box);
				expect([drift?.picture.width, drift?.picture.height]).toEqual([whole.width, whole.height]);
				expect(drift?.picture.data).toEqual(whole.data);
				// The picture kept with the report is the one compared, named with its real size.
				const kept = `main-1.design-${whole.width}x${whole.height}.png`;
				expect(report.screenshots.map((shot) => basename(shot))).toEqual([kept]);
				expect(pngPixels(readFileSync(drift!.shot)).data).toEqual(whole.data);
			});
	});

	test('a part with a place left open, or not at its elements’ box, keeps the cut of its crop', async () => {
		// The tester fills a slot at the plan's size, so that part is built at the plan's size.
		await withTempDir('part-here-', async (folder) => {
			const { proof } = await cardProof(folder, taller(11));
			const inset = { ...proof.picture, box: { ...proof.picture.box, x: 5 } };
			const slots = [{ x: 8, y: 8, width: 104, height: 284 }];
			for (const other of [{ slots }, { picture: inset }]) {
				const report = { screenshots: [] as string[] };
				const drift = await designDrift({ ...proof, ...other }, browserHere(taller(11)), report);
				expect([drift?.picture.width, drift?.picture.height]).toEqual([128, 308]);
			}
		});
	});

	test('the part built as this computer draws it passes: no corner is read off a cut edge', async () => {
		const { failures, report } = await judged(taller(11));
		expect(failures).toEqual([]);
		expect(report.picture?.design.frame).toEqual(report.picture?.seen.frame);
		expect(report.picture?.box).toEqual({ x: 4, y: 4, width: 120, height: 311 });
		expect(
			report.notes.filter((note) => note.startsWith('the design crop main-1.png differs'))
		).toHaveLength(1);
	});

	test('its size is still held against the plan’s crop, within the same limit', async () => {
		// 11px of 300 is inside 2px or 4%; 20px is not, however this computer draws the design.
		expect((await judged(taller(11))).report.picture?.design).toMatchObject({
			width: 120,
			height: 300
		});
		const { failures } = await judged(taller(20));
		expect(failures.map(({ expected, seen }) => [expected, seen])).toEqual([
			[sizeRow, '120x320 px']
		]);
	});
});

describe('a part with one place left open that this computer draws taller', () => {
	test('keeps its own edges here, at the size of its crop', async () => {
		// HubWorkDialog (#1393): Dialog frame is 731px tall here, 720 in the plan. Cut at the crop's
		// size where the render was most like the crop, it lost the frame's own top border row.
		const open = { x: 8, y: 8, width: 104, height: 284 };
		const middle = 4 + open.y + open.height / 2;
		// The colour in the middle of a row of the cut, 128px wide.
		const line = ({ data }: Picture, y: number) => [...data.subarray(y * 512 + 256).subarray(0, 3)];
		const ownEdges = { top: tones.line, bottom: tones.line };
		for (const by of [11, 60])
			await withTempDir('part-here-', async (folder) => {
				const { proof } = await cardProof(folder, taller(by));
				const here = cardPicture(taller(by));
				// The rows the open place is taller by here leave its middle: both own edges stay.
				const above = region(here, { x: 0, y: 0, width: 128, height: middle });
				const below = region(here, { x: 0, y: middle + by, width: 128, height: 308 - middle });
				for (const other of [{ mask: open }, { slots: [open] }]) {
					const report = { screenshots: [] as string[] };
					await designDrift({ ...proof, ...other }, browserHere(taller(by)), report);
					const cut = pngPixels(readFileSync(report.screenshots[0]));
					expect([cut.width, cut.height]).toEqual([128, 308]);
					expect({ top: line(cut, 4), bottom: line(cut, 303) }).toEqual(ownEdges);
					expect(cut.data).toEqual(new Uint8Array([...above.data, ...below.data]));
				}
			});
	});
});

describe('a failed picture of a frame this computer draws at another size than the plan has it', () => {
	// HubWorkDialog (run-hlgx82, #1430): the dialog the plan has 680x720 renders 680x731 here. A
	// page built 720 tall failed on a border row and a content row: neither named those 11px.
	const gap = ({ report }: { report: { notes: string[] } }) =>
		report.notes.filter((note) => note.includes('the plan has it'));
	const told = (size: string, apart: string, cut: string) =>
		`on this computer the design draws this part's frame ${size} px; the plan has it 120x300 px: ${apart} here. Keep the built part at the plan's size, 120x300 px: do not copy this computer's size into it. ${cut}`;

	test('the page, cut at the plan’s box, names the gap with both sizes', async () => {
		const page = await judged(taller(11), plannedCard, { page: true });
		expect(page.failures.length).toBeGreaterThan(0);
		const cut = "Both pictures are cut at the plan's box, not at the frame as drawn here.";
		expect(gap(page)).toEqual([told('120x311', '11 px taller', cut)]);
		expect(`note: ${gap(page)[0]}`.length).toBeLessThanOrEqual(330); // a report line is cut there
	});

	test('a part cut at its own box here names it too, and one brought to the plan’s size', async () => {
		const here = { x: 50, y: 70, width: 140, height: 280 };
		const own = 'The design picture is cut at the frame as drawn here.';
		const apart = '20 px shorter and 20 px wider';
		expect(gap(await judged(here, plannedCard))).toEqual([told('140x280', apart, own)]);
		const open = { x: 8, y: 100, width: 104, height: 100 };
		const sized = "The design picture is brought to the plan's size around its open place.";
		const brought = await judged(taller(20), plannedCard, { open });
		expect(gap(brought)).toEqual([told('120x320', '20 px taller', sized)]);
	});

	test('nothing is said of a frame a pixel off the plan’s size, nor of a picture that passes', async () => {
		const moved = { ...plannedCard, y: plannedCard.y - 6, height: plannedCard.height + 1 };
		const failed = await judged(moved, plannedCard, { page: true });
		expect([failed.failures.length > 0, gap(failed)]).toEqual([true, []]);
		const passed = await judged(taller(11), taller(11), { page: true });
		expect([passed.failures, gap(passed)]).toEqual([[], []]);
	});
});
