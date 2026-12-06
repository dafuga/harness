import { describe, expect, test } from 'vitest';
import type { Elements } from '../../../src/commands/development-tooling/build-command/designCropCandidates.types';
import {
	coveredInside,
	oversizedPart,
	plannedAlike
} from '../../../src/commands/development-tooling/build-command/oversizedParts';

const item = (id: string, parent: string, tag: string, box: number[]) => {
	const [x, y, width, height] = box;
	const rect = { x, y, width, height };
	const blank = { role: '', label: '', text: '', size: '', trimmed: false };
	return { ...blank, id, parent, tag, rect, painted: false };
};
const row = (id: string, parent: string, y: number) => [
	item(id, parent, 'li', [10, y, 200, 20]),
	item(id + 'a', id, 'span', [10, y, 80, 20]),
	item(id + 'b', id, 'b', [100, y, 20, 20])
];
const list = (painted: boolean): Elements => [
	{ ...item('list', '-', 'ul', [0, 0, 220, 80]), painted },
	...row('one', 'list', 10),
	...row('two', 'list', 40),
	...row('far', '-', 200)
];
const piece = (name: string, ids: string[], usedBy: string[] = []) => ({ name, ids, usedBy });

describe('oversized parts', () => {
	test('rows are split off only together with a frame', () => {
		expect(oversizedPart(list(false), ['list'])).toBeUndefined();
		const found = oversizedPart(list(true), ['list'])!;
		expect(found.needs).toEqual([{ kind: 'row', instances: ['one', 'two'] }]);
		expect(oversizedPart(list(true), ['one'])).toBeUndefined();
	});

	test('one kind of control is not too much, two kinds are', () => {
		const strip: Elements = [
			{ ...item('bar', '-', 'div', [0, 0, 300, 30]), painted: true },
			item('save', 'bar', 'button', [0, 0, 60, 30]),
			item('drop', 'bar', 'button', [80, 0, 60, 30]),
			item('name', 'bar', 'input', [160, 0, 100, 30])
		];
		expect(oversizedPart(strip, ['save', 'drop'])).toBeUndefined();
		expect(oversizedPart(strip, ['bar'])!.reason).toBe(
			'holds more than one kind of control: button, input'
		);
		const bar = piece('Bar', ['bar']);
		const button = { kind: 'button', instances: ['save', 'drop'] };
		expect(coveredInside(strip, button, bar, [piece('Save', ['save'])])).toBe(true);
		expect(coveredInside(strip, button, bar, [piece('Name', ['name'])])).toBe(false);
	});

	test('a child the plan already pictures is not planned twice', () => {
		const elements = list(true);
		const need = oversizedPart(elements, ['list'])!.needs[0];
		const parent = piece('List', ['list']);
		expect(coveredInside(elements, need, parent, [piece('Row', ['two'])])).toBe(true);
		const elsewhere = [piece('Far row', ['far'])];
		expect(coveredInside(elements, need, parent, elsewhere)).toBe(false);
		expect(plannedAlike(elements, need, elsewhere)?.name).toBe('Far row');
	});

	test('plannedAlike reuses a control of the same tree at another size, but rows require the same size', () => {
		const elements: Elements = [
			{ ...item('big', '-', 'button', [0, 0, 140, 40]), painted: true },
			{ ...item('small', '-', 'button', [0, 60, 80, 28]), painted: true },
			...row('r1', '-', 120),
			item('r2', '-', 'li', [10, 160, 120, 20]),
			item('r2a', 'r2', 'span', [10, 160, 60, 20]),
			item('r2b', 'r2', 'b', [80, 160, 20, 20])
		];
		expect(
			plannedAlike(elements, { kind: 'button', instances: ['small'] }, [piece('Btn', ['big'])])
				?.name
		).toBe('Btn');
		expect(
			plannedAlike(elements, { kind: 'row', instances: ['r2'] }, [piece('Row', ['r1'])])
		).toBeUndefined();
	});
});

describe('tile vs row naming', () => {
	test('names boxy side-by-side tiles as cards instead of rows', () => {
		const tile = (id: string, x: number) => [
			{ ...item(id, 'grid', 'li', [x, 10, 171, 162]), painted: true },
			item(id + 'a', id, 'div', [x + 12, 22, 88, 24]),
			item(id + 'b', id, 'span', [x + 12, 120, 96, 29])
		];
		const grid: Elements = [
			{ ...item('grid', '-', 'ul', [0, 0, 720, 180]), painted: true },
			...tile('c1', 10),
			...tile('c2', 193),
			...tile('c3', 376)
		];
		expect(oversizedPart(grid, ['grid'])!.needs).toEqual([
			{ kind: 'card', instances: ['c1', 'c2', 'c3'] }
		]);
	});
});
