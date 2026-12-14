import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { editArtboard } from '../../src/services/planning-collaboration/design-canvas-service/editArtboard';
import { DesignCanvasError } from '../../packages/reports/src/models/planning-collaboration/DesignCanvasError';
import type { CanvasArtboard } from '../../packages/reports/src/utils/planning-collaboration/designCanvas.types';

const unitId = 'service.planning-collaboration-design-canvas-service-edit-artboard';
const symbol = 'editArtboard';
const evidence = 'examples-cases';

function boards(): CanvasArtboard[] {
	return [
		{ file: 'a.html', title: 'A' },
		{ file: 'b.html', title: 'B', x: 10, y: 20 },
		{ file: 'c.html', title: 'C' }
	];
}

/** The error a call throws, or undefined when it returns. */
function thrownBy(run: () => unknown): unknown {
	try {
		run();
	} catch (error) {
		return error;
	}
	return undefined;
}

/** A thrown error as JSON: its name and message. */
function plain(error: unknown): { name: string; message: string } | null {
	return error instanceof Error ? { name: error.name, message: error.message } : null;
}

test('Retitles and places only the named artboard', () => {
	const input = boards();
	const change = { title: 'Alpha', position: { x: 5, y: 6 } };
	const result = editArtboard(input, 'a.html', change);

	expect(result).toEqual([
		{ file: 'a.html', title: 'Alpha', x: 5, y: 6 },
		{ file: 'b.html', title: 'B', x: 10, y: 20 },
		{ file: 'c.html', title: 'C' }
	]);
	expect(input[0]).toEqual({ file: 'a.html', title: 'A' });
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'retitles-and-places-one-artboard',
			evidence,
			file: 'retitles-and-places-one-artboard.json'
		},
		[
			{
				name: 'retitles a.html to Alpha and places it at 5,6 while b.html keeps its placement',
				input: { artboards: boards(), file: 'a.html', change },
				output: result
			}
		]
	);
});

test('A null position removes the hand placement', () => {
	const result = editArtboard(boards(), 'b.html', { position: null });

	expect(result[1]).toEqual({ file: 'b.html', title: 'B' });
	expect(Object.keys(result[1])).toEqual(['file', 'title']);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'null-position-returns-board-to-row',
			evidence,
			file: 'null-position-returns-board-to-row.json'
		},
		[
			{
				name: 'a null position returns b.html to the row and drops its x and y',
				input: { artboards: boards(), file: 'b.html', change: { position: null } },
				output: result
			}
		]
	);
});

test('Moves the board to a new place in the order', () => {
	const result = editArtboard(boards(), 'a.html', { order: 3 });

	expect(result.map((entry) => entry.file)).toEqual(['b.html', 'c.html', 'a.html']);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'moves-board-to-new-order',
			evidence,
			file: 'moves-board-to-new-order.json'
		},
		[
			{
				name: 'order 3 moves a.html to the end of the three boards',
				input: { artboards: boards(), file: 'a.html', change: { order: 3 } },
				output: result
			}
		]
	);
});

test('Rejects an order outside the board count', () => {
	const zero = thrownBy(() => editArtboard(boards(), 'a.html', { order: 0 }));
	const fraction = thrownBy(() => editArtboard(boards(), 'a.html', { order: 1.5 }));

	for (const error of [zero, fraction]) {
		expect(error).toBeInstanceOf(DesignCanvasError);
		expect(plain(error)).toEqual({
			name: 'DesignCanvasError',
			message: '--order must be from 1 to 3.'
		});
	}
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'rejects-out-of-range-order',
			evidence,
			file: 'rejects-out-of-range-order.json'
		},
		[
			{
				name: 'order 0 is below the first place',
				input: { artboards: boards(), file: 'a.html', change: { order: 0 } },
				error: plain(zero)
			},
			{
				name: 'order 1.5 is not a whole place',
				input: { artboards: boards(), file: 'a.html', change: { order: 1.5 } },
				error: plain(fraction)
			}
		]
	);
});
