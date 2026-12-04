import { describe, expect, test } from 'vitest';
import { elementBoxes } from '../../../src/commands/development-tooling/build-command/designCropCandidates';
import { paddedCropBoxes } from '../../../src/commands/development-tooling/build-command/paddedCropBoxes';
import { oneInstance } from '../../../src/commands/development-tooling/build-command/sharedPartCrop';
import type { Elements } from '../../../src/commands/development-tooling/build-command/designCropCandidates.types';
import { framedList, listBoard, spacedCards } from './sharedRowFixture';

/** The picture box of one picked element, with its free space, as the plan cuts it. */
const cut = (elements: Elements, id: string) =>
	paddedCropBoxes(elements, elementBoxes(elements, [id]), listBoard)[0];
const rect = (elements: Elements, id: string) => elements.find((e) => e.id === id)!.rect;

describe('the instance a repeated shared part is cut from', () => {
	test('a row picked under the top border of its framed list gives way to a row clear of the frame', () => {
		// Task Detail, 4 Dec: the model picked the first of four rows, the only one whose box holds
		// the list's top border and round corners; the tester read them as the row's own frame.
		expect(oneInstance(framedList(), { ids: ['row1'] })).toEqual(['row2']);
	});

	test('the last row, above the bottom border and corners, gives way too', () => {
		expect(oneInstance(framedList(), { ids: ['row4'] })).toEqual(['row2']);
	});

	test('a row already clear of the frame is kept as picked', () => {
		expect(oneInstance(framedList(), { ids: ['row3'] })).toEqual(['row3']);
	});

	test('with one instance only, or none clear of the frame, the pick is kept', () => {
		expect(oneInstance(framedList(1), { ids: ['row1'] })).toEqual(['row1']);
		expect(oneInstance(framedList(2), { ids: ['row1'] })).toEqual(['row1']);
	});

	test('a neighbour that holds other elements is no instance of the picked one', () => {
		const chipless = framedList(4, [true, false, false, true]);
		expect(oneInstance(chipless, { ids: ['row1'] })).toEqual(['row1']);
	});

	test('several picked elements are cut as picked', () => {
		expect(oneInstance(framedList(), { ids: ['title1', 'chip1'] })).toEqual(['title1', 'chip1']);
	});
});

describe('the free space around one instance of a repeated part', () => {
	test('reaches into no neighbouring instance: a row is cut at its own box', () => {
		// The row above draws its line in the pixel row just over this one, and the row below
		// starts in this one's last: four pixels of either would show in the picture as a frame.
		const elements = framedList();
		expect(cut(elements, 'row2')).toEqual(rect(elements, 'row2'));
		expect(cut(elements, 'row1')).toEqual(rect(elements, 'row1'));
	});

	test('is kept where the instances lie apart', () => {
		const elements = spacedCards();
		const { x, y, width, height } = rect(elements, 'card2');
		expect(cut(elements, 'card2')).toEqual({
			x: x - 4,
			y: y - 4,
			width: width + 8,
			height: height + 8
		});
	});

	test('is kept around a part that repeats nothing', () => {
		const elements = framedList();
		const { x, y, width, height } = rect(elements, 'chip1');
		expect(cut(elements, 'chip1')).toEqual({
			x: x - 4,
			y: y - 4,
			width: width + 8,
			height: height + 8
		});
	});
});
