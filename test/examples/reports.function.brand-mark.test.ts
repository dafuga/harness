import { test } from 'vitest';
import {
	brandColors,
	brandGrid,
	brandMark,
	brandTiles
} from '../../packages/reports/src/utils/development-tooling/brandMark';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';

test('Defines the five equal tiles on the grid', () => {
	expect(brandGrid).toBe(32);
	expect(brandTiles).toEqual([
		{ id: 0, x: 0, y: 0, size: 10 },
		{ id: 1, x: 22, y: 0, size: 10 },
		{ id: 2, x: 11, y: 11, size: 10 },
		{ id: 3, x: 0, y: 22, size: 10 },
		{ id: 4, x: 22, y: 22, size: 10 }
	]);
	const state = 'defines-the-five-equal-tiles-on-the-grid';
	recordExampleCases(
		{
			unitId: 'reports.function.brand-mark',
			symbol: 'brandMark',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		[
			{ name: 'grid size', input: {}, output: brandGrid },
			{ name: 'ordered tile lattice', input: {}, output: brandTiles },
			{ name: 'brand colors', input: {}, output: brandColors }
		]
	);
});

test('Renders the gold tiles on the rounded navy plate', () => {
	const output = brandMark();
	expect(output).toBe(
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 52"><rect width="52" height="52" rx="10" fill="#0b1a37"/><rect x="10" y="10" width="10" height="10" fill="#f2bf3f"/><rect x="32" y="10" width="10" height="10" fill="#f2bf3f"/><rect x="21" y="21" width="10" height="10" fill="#f2bf3f"/><rect x="10" y="32" width="10" height="10" fill="#f2bf3f"/><rect x="32" y="32" width="10" height="10" fill="#f2bf3f"/></svg>'
	);
	const state = 'renders-the-gold-tiles-on-the-rounded-navy-plate';
	recordExampleCases(
		{
			unitId: 'reports.function.brand-mark',
			symbol: 'brandMark',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		[{ name: 'standalone mark', input: {}, output }]
	);
});

test('Returns a stable standalone SVG string', () => {
	const first = brandMark();
	const second = brandMark();
	expect(first).toBe(second);
	expect(first.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
	expect(first.endsWith('</svg>')).toBe(true);
	const state = 'returns-a-stable-standalone-svg-string';
	recordExampleCases(
		{
			unitId: 'reports.function.brand-mark',
			symbol: 'brandMark',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		[{ name: 'repeated standalone SVG output', input: { calls: 2 }, output: second }]
	);
});
