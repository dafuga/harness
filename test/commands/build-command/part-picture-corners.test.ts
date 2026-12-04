import { describe, expect, test } from 'vitest';
import { pictureFacts } from '../../../src/commands/development-tooling/build-command/part-tester/pictureFacts';
import { contentFailures } from '../../../src/commands/development-tooling/build-command/part-tester/partPictureShape';
import { ownPicture } from '../../../src/commands/development-tooling/build-command/part-tester/pictureFacts';
import type { Rgb } from '../../../src/commands/development-tooling/build-command/part-tester/partPicture.types';
import { dab, drawPart, rounded, tones } from './partPictureDraw';

/** The page behind a centred modal, dimmed, and the light page the tester pictures it on. */
const dimmed: Rgb = [130, 132, 135];
const light: Rgb = [242, 239, 227];
const edge: Rgb = [207, 214, 224];

/** A bordered round frame cut tight to its box: only its corners show what lies behind. */
function frame(back: Rgb, ink?: [number, number, number, number]) {
	const drawn = drawPart({
		...{ size: [160, 120], back, fill: tones.page, border: edge, round: 14 },
		...(ink ? { ink } : {})
	});
	return ownPicture(drawn);
}

describe('a round bordered part whose crop is its own box', () => {
	test('what shows outside its corner arcs is not content', () => {
		const design = frame(dimmed);
		// Words of the page behind reach into one corner of the box.
		dab(design, tones.ink, rounded(157, 0, [3, 3], 0));
		expect(pictureFacts(design).content).toBeUndefined();
		expect(pictureFacts(design).ink).toBe(0);
		expect(contentFailures(pictureFacts(design), pictureFacts(frame(light)))).toEqual([]);
	});

	test('what it draws inside is still content', () => {
		const facts = pictureFacts(frame(dimmed, [40, 30, 20, 10]));
		expect(facts.content).toEqual({ x: 40, y: 30, width: 20, height: 10 });
	});

	test('a square bordered box keeps what it draws in its corner', () => {
		const drawn = drawPart({
			...{ size: [160, 120], back: dimmed, fill: tones.page, border: edge },
			ink: [4, 4, 6, 6]
		});
		expect(pictureFacts(ownPicture(drawn)).content).toEqual({ x: 4, y: 4, width: 6, height: 6 });
	});
});
