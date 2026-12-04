import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import {
	partTextMode,
	pictureTextMode
} from '../../../src/commands/development-tooling/build-command/part-tester/pictureTextMode';
import { flat, tones } from './partPictureDraw';
import { laid, pngOf, stems } from './partTextModeDraw';

const folder = mkdtempSync(join(tmpdir(), 'text-mode-'));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

/** A crop file in a plan folder of its own, with the plan's record of where it was cut. */
function plan(name: string, crop: Buffer, cut = { x: 0, y: 0 }) {
	const file = join(folder, `${name}.png`);
	writeFileSync(file, crop);
	writeFileSync(
		join(folder, 'run.json'),
		JSON.stringify({ crops: [{ file: `${name}.png`, ...cut }] })
	);
	return { crop: file, must: true };
}
const box = { x: 4, y: 4, width: 112, height: 16 };
const part = (rows: object) => ({ part: 'Open plan button', rows: [], ...rows }) as never;

describe('the text mode of a stored design crop', () => {
	test('coloured subpixel edges are LCD text, edges alike in every channel are gray', () => {
		expect(pictureTextMode(stems('lcd'))).toBe('lcd');
		expect(pictureTextMode(stems('gray'))).toBe('gray');
		// Coloured text in gray antialiasing is still gray: its edges lie between two colours.
		expect(pictureTextMode(stems('gray', [120, 24], [217, 55, 63]))).toBe('gray');
		expect(pictureTextMode(flat(120, 24, tones.page))).toBe('gray');
	});

	test('a part is pictured as its stored crop shows its text', async () => {
		const stored = plan('shared-9', pngOf(stems('lcd')));
		expect(await partTextMode({ picture: stored, rows: part({ box }) })).toBe('lcd');
		const fresh = plan('shared-9', pngOf(stems('gray')));
		expect(await partTextMode({ picture: fresh, rows: part({ box }) })).toBe('gray');
	});

	test('a dialog page is read inside its own region of the artboard', async () => {
		// HubWorkDialog run-gcn8n6: the page behind the dialog has LCD text, the dialog gray text.
		const board = laid(stems('lcd', [400, 200]), stems('gray', [200, 100]), 100, 50);
		const picture = plan('artboard-0', pngOf(board));
		const region = { x: 100, y: 50, width: 200, height: 100 };
		expect(await partTextMode({ picture, rows: part({ region }) })).toBe('gray');
		const behind = { x: 0, y: 0, width: 400, height: 40 };
		expect(await partTextMode({ picture, rows: part({ region: behind }) })).toBe('lcd');
	});

	test('a part with no crop to read is pictured in gray', async () => {
		const gone = { crop: join(folder, 'gone.png'), must: true };
		expect(await partTextMode({ picture: gone, rows: part({ box }) })).toBe('gray');
		expect(await partTextMode({ rows: part({ box }) })).toBe('gray');
		const none = { ...plan('shared-9', pngOf(stems('lcd'))), none: 'no picture was fixed' };
		expect(await partTextMode({ picture: none, rows: part({ box }) })).toBe('gray');
	});
});
