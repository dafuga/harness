import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import type {
	ContractRow,
	PartRows
} from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import {
	capturePhonePair,
	eyePhonePort,
	inkBox,
	phoneCropBox,
	phonePairFiles
} from '../../../src/commands/development-tooling/build-command/part-tester/partEyePhone';
import { pngBytes } from '../../../src/commands/development-tooling/build-command/part-tester/pngBytes';
import { pngPixels } from '../../../src/commands/development-tooling/build-command/part-tester/pngPixels';
import { withTempDir } from '../../support/temporary';
import { failed, tierOne } from './partEyeFixture';
import { dab, flat, rounded, tones } from './partPictureDraw';

/*
 * The Scheduled page top bar title (HubScheduledPage main-0) cut down to a 100x200 phone
 * artboard: the title and its summary line, and the dialog row that fills the whole artboard
 * and shares the title's id. The dialog is the page's, not the title's: it is no part of the crop.
 */
const view = { width: 100, height: 200 };
const row = (id: string, [x, y, width, height]: number[]): ContractRow => ({
	...{ id, kind: 'text', value: id },
	box: { x, y, width, height }
});
const title = row('p1', [10, 20, 30, 10]);
const summary = row('p2', [10, 40, 50, 10]);
const dialog = { ...row('p1', [0, 0, 100, 200]), kind: 'control' as const, role: 'dialog' };
const phoneRows = [title, summary, dialog];

const part = (phone = true): PartRows => ({
	...{ part: 'Top bar title', rows: [] },
	...(phone ? { phone: { ...view, rows: phoneRows, absent: [] } } : {})
});

/** The phone artboard: the page ground with the two texts as ink. */
const artboard = () => {
	const picture = flat(view.width, view.height, tones.page);
	for (const { box } of [title, summary])
		dab(picture, tones.ink, rounded(box.x, box.y, [box.width, box.height], 0));
	return picture;
};
/** The built phone render: the part alone on the page, its ink at 20..50 by 30..40. */
const render = () => dab(flat(100, 200, tones.page), tones.ink, rounded(20, 30, [30, 10], 0));

describe('the box of a phone crop', () => {
	test('the box around the part phone rows with room, leaving out a row that fills the artboard', () => {
		expect(phoneCropBox(phoneRows, view)).toEqual({ x: 2, y: 12, width: 66, height: 46 });
	});

	test('room stops at the artboard edges', () => {
		expect(phoneCropBox([row('p9', [2, 190, 20, 10])], view)).toEqual({
			...{ x: 0, y: 182 },
			...{ width: 30, height: 18 }
		});
	});

	test('a part whose only row is the whole artboard has no crop', () => {
		expect(phoneCropBox([dialog], view)).toBeUndefined();
	});
});

describe('the ink of a built phone render', () => {
	test('the box around what differs from the page ground, with the same room', () => {
		expect(inkBox(render())).toEqual({ x: 12, y: 22, width: 46, height: 26 });
	});

	test('a blank render has no ink', () => {
		expect(inkBox(flat(30, 30, tones.page))).toBeUndefined();
	});
});

describe('capturing the phone pair of a part', () => {
	const setUp = async (folder: string) => {
		await writeFile(join(folder, 'artboard-0.png'), pngBytes(flat(200, 100, tones.white)));
		await writeFile(join(folder, 'artboard-1.png'), pngBytes(artboard()));
		const shot = join(folder, 'main-0.phone-100x200.png');
		await writeFile(shot, pngBytes(render()));
		return [join(folder, 'main-0.example-1440x900.png'), shot];
	};

	test('the phone artboard crop and the built render crop are written beside the shots', () =>
		withTempDir('part-eye-phone-capture-', async (folder) => {
			const screenshots = await setUp(folder);
			const into = phonePairFiles(folder, 'main-0');
			const pair = await capturePhonePair({ plan: folder, rows: part(), screenshots, into });
			expect(pair).toEqual(into);
			expect(into.design).toBe(join(folder, 'main-0.eye-phone-design.png'));
			const design = pngPixels(await readFile(into.design));
			const built = pngPixels(await readFile(into.built));
			expect([design.width, design.height, built.width, built.height]).toEqual([66, 46, 46, 26]);
			// The title's first pixel lies 8px in from the crop's corner.
			const at = (8 * design.width + 8) * 4;
			expect([...design.data.subarray(at, at + 3)]).toEqual(tones.ink);
		}));

	test.each([
		['the part has no phone facts', { rows: part(false) }],
		['no phone render was taken', { screenshots: ['main-0.example-1440x900.png'] }],
		['the plan has no artboard of the phone size', { plan: '/nowhere' }]
	])('none when %s', (_, given) =>
		withTempDir('part-eye-phone-none-', async (folder) => {
			const screenshots = await setUp(folder);
			const into = phonePairFiles(folder, 'main-0');
			const source = { plan: folder, rows: part(), screenshots, into, ...given };
			expect(await capturePhonePair(source)).toBeUndefined();
		})
	);
});

describe('the phone port the tester gives the eye tier', () => {
	const fail = (viewport: string, screenshots: string[]) => ({
		...tierOne([{ ...failed('phone', 'p1'), viewport }]),
		screenshots: [join('/', 'main-0.example-1440x900.png'), ...screenshots]
	});

	test('a fail with rows at the phone size gets the pair, captured beside the shots', () =>
		withTempDir('part-eye-phone-port-', async (folder) => {
			await writeFile(join(folder, 'artboard-1.png'), pngBytes(artboard()));
			const shot = join(folder, 'main-0.phone-100x200.png');
			await writeFile(shot, pngBytes(render()));
			const into = phonePairFiles(folder, 'main-0');
			const port = await eyePhonePort(fail('100x200', [shot]), {
				plan: folder,
				rows: part(),
				into
			});
			expect(port).toEqual({ phone: into });
		}));

	test('a fail at the desktop size alone captures nothing', () =>
		withTempDir('part-eye-phone-port-desk-', async (folder) => {
			const into = phonePairFiles(folder, 'main-0');
			const port = await eyePhonePort(fail('1440x900', []), { plan: folder, rows: part(), into });
			expect(port).toEqual({});
			await expect(readFile(into.design)).rejects.toThrow();
		}));
});
