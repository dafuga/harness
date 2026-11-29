import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	fitView,
	fullScale,
	zoomAt
} from '../../packages/reports/src/utils/planning-collaboration/fitView';

const unitId = 'reports.function.planning-collaboration-fit-view';

test('Uses the neutral transform on an empty canvas', () => {
	const input = { boards: [], viewport: { width: 800, height: 600 } };
	const output = fitView(input.boards, input.viewport);

	expect(output).toEqual({ x: 0, y: 0, scale: 1 });
	recordExampleCases(
		{
			unitId,
			symbol: 'fitView',
			state: 'uses-the-neutral-transform-on-an-empty-canvas',
			evidence: 'examples-cases',
			file: 'uses-the-neutral-transform-on-an-empty-canvas.json'
		},
		[{ name: 'empty canvas', input, output }]
	);
});

test('Centers a small offset board without upscaling', () => {
	const input = {
		boards: [
			{
				file: 'offset.html',
				title: 'Offset',
				html: '<main></main>',
				problem: null,
				x: 30,
				y: 40,
				width: 100,
				height: 100
			}
		],
		viewport: { width: 800, height: 600 }
	};
	const output = fitView(input.boards, input.viewport);

	expect(output).toEqual({ x: 320, y: 210, scale: 1 });
	recordExampleCases(
		{
			unitId,
			symbol: 'fitView',
			state: 'centers-a-small-offset-board-without-upscaling',
			evidence: 'examples-cases',
			file: 'centers-a-small-offset-board-without-upscaling.json'
		},
		[{ name: 'offset board', input, output }]
	);
});

test('Fits the bounding box of separated boards', () => {
	const input = {
		boards: [
			{
				file: 'left.html',
				title: 'Left',
				html: '<main></main>',
				problem: null,
				x: -100,
				y: 0,
				width: 200,
				height: 100
			},
			{
				file: 'right.html',
				title: 'Right',
				html: '<main></main>',
				problem: null,
				x: 300,
				y: 0,
				width: 200,
				height: 100
			}
		],
		viewport: { width: 496, height: 400 }
	};
	const output = fitView(input.boards, input.viewport);
	const projectedLeft = output.x + input.boards[0].x * output.scale;
	const projectedRight = output.x + 500 * output.scale;
	const projectedTop = output.y;
	const projectedBottom = output.y + 100 * output.scale;

	expect(output.scale).toBeCloseTo((496 - 2 * (496 / 12)) / 600);
	expect(projectedLeft).toBeCloseTo(496 / 12);
	expect(projectedRight).toBeCloseTo(496 - 496 / 12);
	expect((projectedTop + projectedBottom) / 2).toBeCloseTo(200);
	recordExampleCases(
		{
			unitId,
			symbol: 'fitView',
			state: 'fits-the-bounding-box-of-separated-boards',
			evidence: 'examples-cases',
			file: 'fits-the-bounding-box-of-separated-boards.json'
		},
		[{ name: 'separated boards', input, output }]
	);
});

test('Keeps the zoom anchor and clamps zoom', () => {
	const zoomInput = { view: { x: 10, y: 20, scale: 1 }, at: { x: 30, y: 60 }, factor: 2 };
	const zoomOutput = zoomAt(zoomInput.view, zoomInput.at, zoomInput.factor);
	expect(zoomOutput).toEqual({ x: -10, y: -20, scale: 2 });
	recordExampleCases(
		{
			unitId,
			symbol: 'fitView',
			state: 'keeps-the-zoom-anchor-and-clamps-zoom',
			evidence: 'examples-cases',
			file: 'keeps-the-zoom-anchor-and-clamps-zoom.json'
		},
		[{ name: 'anchor stays fixed', input: zoomInput, output: zoomOutput }]
	);

	const clampInput = { view: { x: 10, y: 20, scale: 1 }, at: { x: 30, y: 60 }, factor: 10 };
	const clampOutput = zoomAt(clampInput.view, clampInput.at, clampInput.factor);
	expect(clampOutput.scale).toBe(4);
	recordExampleCases(
		{
			unitId,
			symbol: 'fitView',
			state: 'keeps-the-zoom-anchor-and-clamps-zoom',
			evidence: 'examples-cases',
			file: 'keeps-the-zoom-anchor-and-clamps-zoom.json'
		},
		[{ name: 'scale clamps at maximum', input: clampInput, output: clampOutput }]
	);

	const largeBoard = { board: { width: 400, height: 200 }, viewport: { width: 200, height: 200 } };
	const largeScale = fullScale(largeBoard.board, largeBoard.viewport);
	expect(largeScale).toBe(0.5);
	recordExampleCases(
		{
			unitId,
			symbol: 'fitView',
			state: 'keeps-the-zoom-anchor-and-clamps-zoom',
			evidence: 'examples-cases',
			file: 'keeps-the-zoom-anchor-and-clamps-zoom.json'
		},
		[{ name: 'large board fits viewport', input: largeBoard, output: largeScale }]
	);

	const smallBoard = { board: { width: 100, height: 100 }, viewport: { width: 200, height: 200 } };
	const smallScale = fullScale(smallBoard.board, smallBoard.viewport);
	expect(smallScale).toBe(1);
	recordExampleCases(
		{
			unitId,
			symbol: 'fitView',
			state: 'keeps-the-zoom-anchor-and-clamps-zoom',
			evidence: 'examples-cases',
			file: 'keeps-the-zoom-anchor-and-clamps-zoom.json'
		},
		[{ name: 'small board stays actual size', input: smallBoard, output: smallScale }]
	);
});
