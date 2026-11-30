import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { editArtboard } from '../../src/services/planning-collaboration/design-canvas-service/editArtboard';
import { DesignCanvasError } from '../../packages/reports/src/models/planning-collaboration/DesignCanvasError';
import type { CanvasArtboard } from '../../packages/reports/src/utils/planning-collaboration/designCanvas.types';

const unitId = 'service.planning-collaboration-design-canvas-service-edit-artboard';
const symbol = 'editArtboard';

type Cases = Parameters<typeof recordExampleCases>[1];

function record(state: string, cases: Cases) {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('retitles only the named entry without mutating input', () => {
	const list: CanvasArtboard[] = [
		{ file: 'a', title: 'A', x: 1, y: 2 },
		{ file: 'b', title: 'B' }
	];
	const before = JSON.parse(JSON.stringify(list));
	const input = { title: 'New', order: undefined, position: undefined };
	const result = editArtboard(list, 'a', input);
	const expected = [
		{ file: 'a', title: 'New', x: 1, y: 2 },
		{ file: 'b', title: 'B' }
	];
	expect(result).toStrictEqual(expected);
	expect(list).toStrictEqual(before);
	expect(result).not.toBe(list);
	expect(result[1]).toBe(list[1]);
	const unchanged = editArtboard(list, 'a', {
		title: undefined,
		order: undefined,
		position: undefined
	});
	expect(unchanged).toEqual(list);
	record('retitle', [
		{ name: 'retitle named entry', input: { file: 'a', change: input }, output: result },
		{ name: 'no change fields', input: { file: 'a' }, output: unchanged }
	]);
});

test('a position sets x and y', () => {
	const list: CanvasArtboard[] = [{ file: 'a', title: 'A' }];
	const result = editArtboard(list, 'a', { position: { x: 10, y: 20 } });
	expect(result).toStrictEqual([{ file: 'a', title: 'A', x: 10, y: 20 }]);
	record('place', [
		{ name: 'position sets x and y', input: { list, position: { x: 10, y: 20 } }, output: result }
	]);
});

test('a null position drops x and y', () => {
	const list: CanvasArtboard[] = [{ file: 'a', title: 'A', x: 1, y: 2 }];
	const result = editArtboard(list, 'a', { title: 'T', position: null });
	expect(result).toStrictEqual([{ file: 'a', title: 'T' }]);
	expect(Object.keys(result[0])).not.toContain('x');
	expect(Object.keys(result[0])).not.toContain('y');
	record('unplace', [
		{ name: 'null position drops x and y', input: { list, position: null }, output: result }
	]);
});

test('moves the entry to the 1-based order', () => {
	const list: CanvasArtboard[] = [
		{ file: 'a', title: 'A' },
		{ file: 'b', title: 'B' },
		{ file: 'c', title: 'C' }
	];
	const before = JSON.parse(JSON.stringify(list));
	const toFirst = editArtboard(list, 'c', { order: 1 });
	const toLast = editArtboard(list, 'a', { order: 3 });
	expect(toFirst.map((entry) => entry.file)).toStrictEqual(['c', 'a', 'b']);
	expect(toLast.map((entry) => entry.file)).toStrictEqual(['b', 'c', 'a']);
	expect(list).toStrictEqual(before);
	record('reorder', [
		{ name: 'move c to order 1', input: { file: 'c', order: 1 }, output: toFirst },
		{ name: 'move a to order 3', input: { file: 'a', order: 3 }, output: toLast }
	]);
});

test('rejects an order outside 1..length or non-integer', () => {
	const list: CanvasArtboard[] = [
		{ file: 'a', title: 'A' },
		{ file: 'b', title: 'B' }
	];
	const message = '--order must be from 1 to 2.';
	const cases: Cases = [0, 3, 1.5, Number.NaN].map((order) => {
		let error: unknown;
		try {
			editArtboard(list, 'a', { order });
		} catch (caught) {
			error = caught;
		}
		expect(error).toBeInstanceOf(DesignCanvasError);
		expect((error as Error).message).toBe(message);
		return { name: `order ${order} rejected`, input: { file: 'a', order }, error: message };
	});
	record('bad-order', cases);
});
