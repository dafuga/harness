import { describe, expect, test } from 'vitest';
import {
	cutPicture,
	likestPlace,
	reachAround
} from '../../../src/commands/development-tooling/build-command/part-tester/partPictureAlign';
import type { DesignBox as Box } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import type { Picture } from '../../../src/commands/development-tooling/build-command/part-tester/partPicture.types';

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
