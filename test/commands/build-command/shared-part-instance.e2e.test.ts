import { describe, expect, test } from 'vitest';
import {
	elementBoxes,
	renderedCropBoxes
} from '../../../src/commands/development-tooling/build-command/designCropCandidates';
import { inspectPlanBoard } from '../../../src/commands/development-tooling/build-command/designPlanArtboard';
import { paddedCropBoxes } from '../../../src/commands/development-tooling/build-command/paddedCropBoxes';
import { pictureFacts } from '../../../src/commands/development-tooling/build-command/part-tester/pictureFacts';
import { pngPixels } from '../../../src/commands/development-tooling/build-command/part-tester/pngPixels';
import { oneInstance } from '../../../src/commands/development-tooling/build-command/sharedPartCrop';
import type { Rgb } from '../../../src/commands/development-tooling/build-command/part-tester/partPicture.types';
import { listArtboard, listColours, listView } from './sharedRowFixture';

/**
 * Plan the repeated row as the plan does: measure the artboard, take the pick a model gave (the
 * row holding the given title), settle it to the instance that is cut, cut that box with its
 * free space, and read the picture with the reader the part tester uses on a design crop.
 */
async function plannedRow(title: string) {
	return inspectPlanBoard(process.cwd(), listArtboard, async (board) => {
		await board.setViewportSize(listView);
		const elements = await renderedCropBoxes(board);
		const text = elements.find((e) => e.tag === 'text' && e.text === title)!;
		const picked = elements.find((e) => e.id === text.parent)!.parent;
		const ids = oneInstance(elements, { ids: [picked] });
		const [box] = elementBoxes(elements, ids);
		const [clip] = paddedCropBoxes(elements, [box], listView);
		const pixels = pngPixels(await board.screenshot({ clip, animations: 'disabled' }));
		const picture = { ...pixels, box: { ...box, x: box.x - clip.x, y: box.y - clip.y } };
		return { box, clip, picture, facts: pictureFacts(picture) };
	});
}

/** How many pixels of an area of a picture are exactly one colour. */
function count(
	{ data, width }: { data: Uint8Array | Buffer; width: number },
	colour: readonly number[],
	area: { x: number; y: number; width: number; height: number }
) {
	let found = 0;
	for (let y = area.y; y < area.y + area.height; y++)
		for (let x = area.x; x < area.x + area.width; x++) {
			const at = (y * width + x) * 4;
			if (colour.every((value, channel) => data[at + channel] === value)) found++;
		}
	return found;
}

describe('the design crop of a row repeated inside a framed list', () => {
	test('shows the frame the row draws itself, not the border and corners of its list', async () => {
		// Task Detail, 4 Dec: the first row's crop held the list's top border and round corners.
		// The tester read "four sides, radius 8" off the picture while the row's own CSS says a
		// line below only, and the worker drew a full border to satisfy the picture.
		const { box, clip, picture, facts } = await plannedRow('Pack the first box');
		const whole = { x: 0, y: 0, width: picture.width, height: picture.height };
		// No pixel of the page: the page shows only outside the list's round corners.
		expect(count(picture, listColours.page, whole)).toBe(0);
		// No line across the top of the picture: the list's border, or a neighbour's line.
		const top = count(picture, listColours.line, { ...whole, height: 4 });
		expect(top).toBe(0);
		// The picture is the row's own box: no pixel rows of the row above or below around it.
		expect(clip).toEqual(box);
		expect(facts.frame.sides).toEqual(['bottom']);
		expect(facts.frame.colour).toEqual([...listColours.line] as Rgb);
		expect(facts.frame.radius ?? 0).toBeLessThan(1.5);
		expect(facts.background).toEqual([...listColours.fill] as Rgb);
	}, 120_000);
});
