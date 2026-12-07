import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import type { DesignBox } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { designDrift } from '../../../src/commands/development-tooling/build-command/part-tester/partPictureBoard';
import {
	cropPieces,
	keepPieces,
	placesNote
} from '../../../src/commands/development-tooling/build-command/part-tester/partPicturePieces';
import { pngBytes } from '../../../src/commands/development-tooling/build-command/part-tester/pngBytes';
import { pngPixels } from '../../../src/commands/development-tooling/build-command/part-tester/pngPixels';
import type {
	BoardShot,
	DesignProof,
	Picture
} from '../../../src/commands/development-tooling/build-command/part-tester/partPicture.types';
import type { PartPage } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { withTempDir } from '../../support/temporary';

type Rgb = [number, number, number];
const board = { width: 120, height: 100 };
const [yellow, surface, line]: Rgb[] = [
	[242, 239, 227],
	[242, 245, 250],
	[120, 130, 140]
];

function solid({ width, height }: { width: number; height: number }, rgb: Rgb): Picture {
	const data = new Uint8Array(width * height * 4);
	for (let at = 0; at < data.length; at += 4) data.set([...rgb, 255], at);
	return { width, height, data };
}
function paint(picture: Picture, { x, y, width, height }: DesignBox, rgb: Rgb) {
	for (let row = y; row < y + height; row++)
		for (let col = x; col < x + width; col++)
			picture.data.set([...rgb, 255], (row * picture.width + col) * 4);
}
function region(picture: Picture, { x, y, width, height }: DesignBox): Picture {
	const out = solid({ width, height }, [0, 0, 0]);
	for (let row = 0; row < height; row++) {
		const from = ((y + row) * picture.width + x) * 4;
		out.data.set(picture.data.subarray(from, from + width * 4), row * width * 4);
	}
	return out;
}
const pixel = (picture: Picture, x: number, y: number) => [
	...picture.data.subarray((y * picture.width + x) * 4, (y * picture.width + x) * 4 + 3)
];

/** Two buttons on a light yellow page, as HubAboutPage draws its Mac app button twice. */
const buttons = [
	{ x: 60, y: 10, width: 30, height: 12 },
	{ x: 20, y: 70, width: 30, height: 12 }
];
function page(): Picture {
	const drawn = solid(board, yellow);
	for (const button of buttons) {
		paint(drawn, button, line);
		paint(drawn, { ...button, x: button.x + 1, y: button.y + 1, width: 28, height: 10 }, surface);
	}
	return drawn;
}
const element = (id: string, parent: string, rect: DesignBox) => ({
	...{ id, parent, tag: id === 'e0' ? 'body' : 'button', role: '', label: '', text: '' },
	...{ size: '', rect, painted: true, trimmed: false }
});
const elements = [
	element('e0', '', { x: 0, y: 0, ...board }),
	element('e1', 'e0', buttons[0]),
	element('e2', 'e0', buttons[1])
];
/** The plan's cut: each button with four pixels of free space, white between the two. */
const place = { x: 16, y: 6 };
const cut = { ...place, width: 78, height: 80 };
const pieces = [
	{ x: 40, y: 0, width: 38, height: 20 },
	{ x: 0, y: 60, width: 38, height: 20 }
];

/** A plan folder holding a crop cut from two places, and the saved artboard it was cut from. */
async function planFolder(folder: string, separate = true) {
	const crop = join(folder, 'main-8.png');
	await writeFile(crop, pngBytes(keepPieces(region(page(), cut), pieces)));
	const visual = [{ image: 'main-8.png', elementIds: ['e1', 'e2'], separate }];
	const crops = [{ file: 'main-8.png', ...place }];
	await writeFile(join(folder, 'run.json'), JSON.stringify({ crops, check: { visual } }));
	await writeFile(join(folder, 'elements.json'), JSON.stringify(elements));
	const render = { html: 'artboard-0.html', viewport: board };
	await writeFile(join(folder, 'artboard-render.json'), JSON.stringify(render));
	await writeFile(join(folder, 'artboard-0.html'), '<!doctype html><p>two buttons</p>');
	return crop;
}
/** The browser of this computer: it renders the whole artboard, nothing left white. */
const browser: PartPage = {
	async board({ clip, shot }: BoardShot) {
		await writeFile(shot, pngBytes(region(page(), clip)));
		return undefined;
	},
	look: () => Promise.reject(new Error('the drift check looks at no part')),
	close: () => Promise.resolve()
};
/** The proof the tester reads before the part is rendered: the crop, and its pieces when it has them. */
async function proofOf(folder: string, crop: string): Promise<DesignProof> {
	await mkdir(join(folder, 'out'), { recursive: true });
	const picture = { ...pngPixels(readFileSync(crop)), box: { x: 4, y: 4, width: 70, height: 72 } };
	const shot = join(folder, 'out', 'main-8.built.png');
	const cutFrom = await cropPieces(crop, place, board);
	const proof = { crop, picture, place, room: [4, 4, 4, 4] as DesignProof['room'], shot };
	return { ...proof, whole: false, ...(cutFrom ? { pieces: cutFrom } : {}) };
}

describe('a crop the plan cut from separate places of the design', () => {
	test('keeps each piece as drawn and leaves the rest white, as the plan cuts it', () => {
		const kept = keepPieces(region(page(), cut), pieces);
		expect([kept.width, kept.height]).toEqual([78, 80]);
		expect(pixel(kept, 50, 10)).toEqual(surface);
		expect(pixel(kept, 41, 1)).toEqual(yellow);
		expect(pixel(kept, 20, 30)).toEqual([255, 255, 255]);
		expect(pixel(kept, 77, 79)).toEqual([255, 255, 255]);
	});

	test('reads its pieces from the plan run, in the crop’s own pixels', async () => {
		await withTempDir('crop-pieces-', async (folder) => {
			const crop = await planFolder(folder);
			expect(await cropPieces(crop, place, board)).toEqual(pieces);
			await planFolder(folder, false);
			expect(await cropPieces(crop, place, board)).toBeUndefined();
			await writeFile(join(folder, 'run.json'), JSON.stringify({ crops: [] }));
			expect(await cropPieces(crop, place, board)).toBeUndefined();
		});
	});

	test('matches this computer’s render once that is cut the same way', async () => {
		// HubAboutPage main-8: the render was held whole against a crop white between its pieces.
		await withTempDir('crop-pieces-', async (folder) => {
			const proof = await proofOf(folder, await planFolder(folder));
			expect(proof.pieces).toEqual(pieces);
			const report = { screenshots: [] as string[] };
			expect(await designDrift(proof, browser, report)).toBeUndefined();
			const [shot] = report.screenshots;
			expect(pixel(pngPixels(readFileSync(shot)), 20, 30)).toEqual([255, 255, 255]);
		});
	});

	test('a picture fail on it names the plan’s cut and the re-plan, as no part draws the gaps', () => {
		// HubAboutPage main-8: the eye then judged REAL for the 1150 px between the two buttons.
		expect(placesNote('main-8.png', 2)).toBe(
			"the design crop main-8.png holds this part at 2 separate places of the page, white between them, and the built part is held against that whole picture: no part built alone draws the page's spacing between its places, so a picture fail here may be the plan's, not the part's. Re-plan the page so this part is cut at one of its places"
		);
	});
});

describe('a crop that differs from how this computer renders the design', () => {
	test('gives this computer’s render as the design to hold the built part against', async () => {
		// HubHomePage Card frame: cut where other fonts drew it, so no part built here matched it.
		await withTempDir('crop-pieces-', async (folder) => {
			const proof = await proofOf(folder, await planFolder(folder, false));
			const report = { screenshots: [] as string[] };
			const drift = await designDrift(proof, browser, report);
			expect(drift?.shot).toBe(report.screenshots[0]);
			expect(drift?.picture.box).toEqual(proof.picture.box);
			expect(pixel(drift!.picture, 20, 30)).toEqual(yellow);
			expect(drift?.note).toMatch(
				/^the design crop main-8\.png differs from how this computer renders the plan's saved artboard at 120x100 \(the crop has .+; rendered here: .+\): the built part is held against this computer's render, main-8\.design-78x80\.png$/
			);
		});
	});
});
