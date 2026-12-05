import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { editArtboard } from '../../src/services/planning-collaboration/design-canvas-service/editArtboard';
import { DesignCanvasError } from '../../packages/reports/src/models/planning-collaboration/DesignCanvasError';

const unitId = 'service.planning-collaboration-design-canvas-service-edit-artboard';
const symbol = 'editArtboard';

/** Returns the message of the DesignCanvasError that editArtboard throws for this call. */
function rejectionMessage(run: () => unknown): string {
	try {
		run();
	} catch (caught) {
		expect(caught).toBeInstanceOf(DesignCanvasError);
		return (caught as Error).message;
	}
	throw new Error('Expected editArtboard to reject the request.');
}

test('retitle changes only the named entry without mutating the input', () => {
	const list = [
		{ file: 'a', title: 'A', x: 1, y: 2 },
		{ file: 'b', title: 'B' }
	];
	const snapshot = JSON.parse(JSON.stringify(list));
	const result = editArtboard(list, 'a', { title: 'New', order: undefined, position: undefined });
	expect(result).toEqual([
		{ file: 'a', title: 'New', x: 1, y: 2 },
		{ file: 'b', title: 'B' }
	]);
	expect(list).toEqual(snapshot);
	expect(result).not.toBe(list);
	expect(result[1]).toBe(list[1]);
	const unchanged = editArtboard(list, 'a', {
		title: undefined,
		order: undefined,
		position: undefined
	});
	expect(unchanged).toEqual(list);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'retitle',
			evidence: 'examples-cases',
			file: 'retitle.json'
		},
		[
			{
				name: 'retitles only the named entry',
				input: { list: snapshot, file: 'a', change: { title: 'New' } },
				output: result
			},
			{
				name: 'all change fields undefined keeps the list by value',
				input: { list: snapshot, file: 'a', change: {} },
				output: unchanged
			}
		]
	);
});

test('place sets x and y on the named entry', () => {
	const list = [{ file: 'a', title: 'A' }];
	const result = editArtboard(list, 'a', { position: { x: 10, y: 20 } });
	expect(result).toStrictEqual([{ file: 'a', title: 'A', x: 10, y: 20 }]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'place',
			evidence: 'examples-cases',
			file: 'place.json'
		},
		[
			{
				name: 'position sets x and y',
				input: { list, file: 'a', change: { position: { x: 10, y: 20 } } },
				output: result
			}
		]
	);
});

test('unplace drops x and y from the named entry', () => {
	const list = [{ file: 'a', title: 'A', x: 1, y: 2 }];
	const result = editArtboard(list, 'a', { title: 'T', position: null });
	expect(result).toStrictEqual([{ file: 'a', title: 'T' }]);
	expect(Object.keys(result[0])).not.toContain('x');
	expect(Object.keys(result[0])).not.toContain('y');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'unplace',
			evidence: 'examples-cases',
			file: 'unplace.json'
		},
		[
			{
				name: 'null position returns the board to the row',
				input: { list, file: 'a', change: { title: 'T', position: null } },
				output: result
			}
		]
	);
});

test('reorder moves the entry to its 1-based order', () => {
	const list = [
		{ file: 'a', title: 'A' },
		{ file: 'b', title: 'B' },
		{ file: 'c', title: 'C' }
	];
	const snapshot = JSON.parse(JSON.stringify(list));
	const toFront = editArtboard(list, 'c', { order: 1 });
	const toBack = editArtboard(list, 'a', { order: 3 });
	expect(toFront.map((entry) => entry.file)).toEqual(['c', 'a', 'b']);
	expect(toBack.map((entry) => entry.file)).toEqual(['b', 'c', 'a']);
	expect(list).toEqual(snapshot);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'reorder',
			evidence: 'examples-cases',
			file: 'reorder.json'
		},
		[
			{
				name: 'order 1 moves c to the front',
				input: { list: snapshot, file: 'c', change: { order: 1 } },
				output: toFront
			},
			{
				name: 'order 3 moves a to the back',
				input: { list: snapshot, file: 'a', change: { order: 3 } },
				output: toBack
			}
		]
	);
});

test('bad order is rejected with a DesignCanvasError', () => {
	const list = [
		{ file: 'a', title: 'A' },
		{ file: 'b', title: 'B' }
	];
	const orders = [0, 3, 1.5, Number.NaN];
	const message = '--order must be from 1 to 2.';
	const cases = orders.map((order) => {
		const error = rejectionMessage(() => editArtboard(list, 'a', { order }));
		expect(error).toBe(message);
		return {
			name: `order ${String(order)} is rejected`,
			input: { list, file: 'a', change: { order: String(order) } },
			error
		};
	});
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'bad-order',
			evidence: 'examples-cases',
			file: 'bad-order.json'
		},
		cases
	);
});
